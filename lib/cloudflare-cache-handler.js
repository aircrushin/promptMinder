import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";

const MIN_CACHE_TTL_SECONDS = 60;
const MAX_CACHE_TTL_SECONDS = 31536000;
const DEFAULT_TTL_SECONDS = 60 * 60 * 24 * 7;
const DEFAULT_TAG_CACHE_TTL_MS = 5000;
const DEFAULT_MAX_MEMORY_CACHE_SIZE = 16 * 1024 * 1024;
const DEFAULT_MAX_TAG_CACHE_ENTRIES = 2048;
const DEFAULT_CACHE_ORIGIN = "https://vinext-cache.prompt-minder.com";
const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;
const VALID_KINDS = new Set([
  "FETCH",
  "APP_PAGE",
  "PAGES",
  "APP_ROUTE",
  "REDIRECT",
  "IMAGE",
]);
const CLOUDFLARE_CONTEXT_SYMBOL = Symbol.for("__cloudflare-context__");

function isUnknownRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function clampTtlSeconds(value, fallback = DEFAULT_TTL_SECONDS) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return fallback;
  }
  return Math.max(MIN_CACHE_TTL_SECONDS, Math.min(MAX_CACHE_TTL_SECONDS, Math.ceil(value)));
}

function normalizeOrigin(origin) {
  if (typeof origin !== "string" || !origin.trim()) return DEFAULT_CACHE_ORIGIN;
  return origin.trim().replace(/\/+$/, "");
}

function normalizePathPrefix(appPrefix) {
  if (typeof appPrefix !== "string" || !appPrefix.trim()) return "v1/";
  const cleaned = appPrefix.trim().replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return cleaned ? `v1/${cleaned}/` : "v1/";
}

function sha256Hex(value) {
  return createHash("sha256").update(String(value)).digest("hex");
}

function validateTag(tag) {
  if (typeof tag !== "string" || tag.length === 0) return null;
  if (/[\x00-\x1f\\]/.test(tag)) return null;
  return tag;
}

function validUniqueTags(tags) {
  const result = [];
  const seen = new Set();
  for (const tag of tags) {
    const valid = validateTag(tag);
    if (!valid || seen.has(valid)) continue;
    seen.add(valid);
    result.push(valid);
  }
  return result;
}

function readStringArrayField(ctx, field) {
  const value = ctx?.[field];
  if (!Array.isArray(value)) return [];
  return value.filter((item) => typeof item === "string");
}

function readPositiveNumberField(ctx, field) {
  const value = ctx?.[field];
  return typeof value === "number" && value > 0 ? value : undefined;
}

function readCacheControlRevalidate(ctx) {
  const nested = ctx?.cacheControl?.revalidate;
  if (typeof nested === "number" || nested === false) return nested;
  const direct = ctx?.revalidate;
  if (typeof direct === "number" || direct === false) return direct;
  return undefined;
}

function readCacheControlNumber(ctx, field) {
  const nested = ctx?.cacheControl?.[field];
  if (typeof nested === "number") return nested;
  const direct = ctx?.[field];
  if (typeof direct === "number") return direct;
  return undefined;
}

function readCacheTimestamp(ctx, fallback) {
  const ts = ctx?.timestamp;
  return typeof ts === "number" && Number.isFinite(ts) ? ts : fallback;
}

function toStoredLifetime(seconds) {
  if (seconds === Infinity) return "Infinity";
  if (seconds === -Infinity) return "-Infinity";
  return seconds;
}

function isStoredLifetime(value) {
  return typeof value === "number" || value === "Infinity" || value === "-Infinity";
}

function isStaleTagInvalidation(durations) {
  return durations !== undefined && !(typeof durations.expire === "number" && durations.expire <= 0);
}

function hasTagMarkerData(marker) {
  return marker !== undefined && (marker.expired !== undefined || marker.stale !== undefined);
}

function isMarkerHardExpired(marker, now) {
  if (!marker || marker.expired === undefined) return false;
  if (Number.isNaN(marker.expired)) return true;
  const pending = marker.stale !== undefined && marker.expired > now;
  return !pending;
}

function mergeTagMarkers(existing, incoming, now) {
  if (!hasTagMarkerData(existing)) return incoming;
  if (!hasTagMarkerData(incoming)) return existing;

  if (Number.isNaN(existing.expired) || Number.isNaN(incoming.expired)) {
    return { expired: Number.NaN };
  }

  const existingHard = isMarkerHardExpired(existing, now);
  const incomingHard = isMarkerHardExpired(incoming, now);

  let stale;
  if (existing.stale !== undefined && incoming.stale !== undefined) {
    stale = Math.max(existing.stale, incoming.stale);
  } else {
    stale = existing.stale ?? incoming.stale;
  }

  let expired;
  if (existingHard && incomingHard) {
    expired = Math.max(existing.expired, incoming.expired);
  } else if (existingHard) {
    expired = existing.expired;
  } else if (incomingHard) {
    expired = incoming.expired;
  } else if (existing.expired !== undefined && incoming.expired !== undefined) {
    expired = Math.min(existing.expired, incoming.expired);
  } else {
    expired = existing.expired ?? incoming.expired;
  }

  if (stale !== undefined && expired !== undefined && (existingHard || incomingHard) && stale <= expired) {
    stale = undefined;
  }

  return {
    ...(stale === undefined ? {} : { stale }),
    ...(expired === undefined ? {} : { expired }),
  };
}

function parseTagMarker(raw) {
  if (raw === null || raw === undefined) return {};
  if (!raw.startsWith("{")) {
    return { expired: /^\d+$/.test(raw) ? Number(raw) : Number.NaN };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { expired: Number.NaN };
  }
  if (!isUnknownRecord(parsed)) return { expired: Number.NaN };
  const { stale, expired } = parsed;
  if (
    (stale === undefined && expired === undefined) ||
    (stale !== undefined && typeof stale !== "number") ||
    (expired !== undefined && typeof expired !== "number")
  ) {
    return { expired: Number.NaN };
  }
  return {
    ...(stale === undefined ? {} : { stale }),
    ...(expired === undefined ? {} : { expired }),
  };
}

function arrayBufferToBase64(buffer) {
  return Buffer.from(buffer).toString("base64");
}

function safeBase64ToArrayBuffer(base64) {
  if (typeof base64 !== "string" || !BASE64_RE.test(base64) || base64.length % 4 !== 0) {
    return null;
  }
  try {
    const buf = Buffer.from(base64, "base64");
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  } catch {
    return null;
  }
}

function serializeForJSON(value) {
  if (value.kind === "APP_PAGE") {
    return {
      ...value,
      rscData: value.rscData ? arrayBufferToBase64(value.rscData) : undefined,
    };
  }
  if (value.kind === "APP_ROUTE") {
    return {
      ...value,
      body: arrayBufferToBase64(value.body),
    };
  }
  if (value.kind === "IMAGE") {
    return {
      ...value,
      buffer: arrayBufferToBase64(value.buffer),
    };
  }
  return value;
}

function restoreArrayBuffers(value) {
  if (value.kind === "APP_PAGE") {
    if (typeof value.rscData === "string") {
      const decoded = safeBase64ToArrayBuffer(value.rscData);
      if (!decoded) return null;
      return { ...value, rscData: decoded };
    }
    return value;
  }
  if (value.kind === "APP_ROUTE") {
    if (typeof value.body === "string") {
      const decoded = safeBase64ToArrayBuffer(value.body);
      if (!decoded) return null;
      return { ...value, body: decoded };
    }
    return value;
  }
  if (value.kind === "IMAGE") {
    if (typeof value.buffer === "string") {
      const decoded = safeBase64ToArrayBuffer(value.buffer);
      if (!decoded) return null;
      return { ...value, buffer: decoded };
    }
    return value;
  }
  return value;
}

function validateCacheEntry(raw) {
  if (!isUnknownRecord(raw)) return null;
  if (typeof raw.lastModified !== "number") return null;
  if (!Array.isArray(raw.tags)) return null;
  if (raw.revalidateAt !== null && typeof raw.revalidateAt !== "number") return null;
  if (raw.expireAt !== undefined && raw.expireAt !== null && typeof raw.expireAt !== "number") {
    return null;
  }
  let normalizedCacheControl;
  if (raw.cacheControl !== undefined) {
    if (!isUnknownRecord(raw.cacheControl)) return null;
    if (typeof raw.cacheControl.revalidate !== "number" && raw.cacheControl.revalidate !== false) {
      return null;
    }
    for (const field of ["expire", "stale"]) {
      const seconds = raw.cacheControl[field];
      if (seconds !== undefined && !isStoredLifetime(seconds)) return null;
    }
    const { revalidate, expire, stale } = raw.cacheControl;
    normalizedCacheControl = {
      revalidate: revalidate === false ? Infinity : revalidate,
      ...(expire === undefined ? {} : { expire: Number(expire) }),
      ...(stale === undefined ? {} : { stale: Number(stale) }),
    };
  }
  if (raw.value !== null) {
    if (!isUnknownRecord(raw.value)) return null;
    if (typeof raw.value.kind !== "string" || !VALID_KINDS.has(raw.value.kind)) return null;
  }
  return {
    value: raw.value,
    tags: raw.tags,
    lastModified: raw.lastModified,
    revalidateAt: raw.revalidateAt,
    expireAt: raw.expireAt ?? null,
    ...(normalizedCacheControl === undefined ? {} : { cacheControl: normalizedCacheControl }),
  };
}

function estimateStringMapSize(map) {
  if (!map || typeof map !== "object") return 0;
  let size = 0;
  for (const [k, v] of Object.entries(map)) {
    size += k.length;
    if (Array.isArray(v)) {
      for (const item of v) size += String(item).length;
    } else if (v !== undefined && v !== null) {
      size += String(v).length;
    }
  }
  return size;
}

function estimateValueSize(value) {
  if (value === null || value === undefined) return 32;
  switch (value.kind) {
    case "FETCH":
      return (typeof value.data?.body === "string" ? value.data.body.length : 0) + estimateStringMapSize(value.data?.headers) + 128;
    case "APP_PAGE":
      return (typeof value.html === "string" ? value.html.length : 0) + (value.rscData?.byteLength ?? 0) + estimateStringMapSize(value.headers) + 128;
    case "PAGES":
      return (typeof value.html === "string" ? value.html.length : 0) + JSON.stringify(value.pageData ?? "").length + estimateStringMapSize(value.headers) + 128;
    case "APP_ROUTE":
      return (value.body?.byteLength ?? 0) + estimateStringMapSize(value.headers) + 128;
    case "IMAGE":
      return (value.buffer?.byteLength ?? 0) + 128;
    case "REDIRECT":
      return JSON.stringify(value.props ?? "").length + 64;
    default:
      return 256;
  }
}

function estimateEntrySize(entry) {
  let size = estimateValueSize(entry.value) + 128;
  for (const tag of entry.tags) size += tag.length;
  return size;
}

/**
 * Zero-KV Cloudflare data cache handler.
 *
 * Uses a two-tier cache that never touches Cloudflare Workers KV:
 * - L1: bounded per-isolate in-memory LRU cache for instant warm hits
 * - L2: Cloudflare Workers Cache API (`caches.default`) scoped to the edge PoP
 *
 * Supports time-based SWR (`revalidateAt`), hard expiry (`expireAt`), and
 * PoP-local tag invalidation (`revalidateTag`) with zero KV put/get quota usage.
 * Because Cloudflare Workers Cache API (`caches.default`) is scoped per edge PoP,
 * cross-PoP consistency relies on time-based revalidation rather than global KV
 * replication.
 */
export class WorkersCacheApiHandler {
  constructor(options = {}) {
    this._explicitCache = options.cache ?? null;
    this._ctx = options.ctx ?? null;
    this._getExecutionContext = typeof options.getExecutionContext === "function" ? options.getExecutionContext : null;
    this.cacheOrigin = normalizeOrigin(options.cacheOrigin);
    this.pathPrefix = normalizePathPrefix(options.appPrefix);
    this.ttlSeconds = clampTtlSeconds(options.ttlSeconds, DEFAULT_TTL_SECONDS);
    this.tagMarkerTtlSeconds = clampTtlSeconds(options.tagMarkerTtlSeconds, Math.max(this.ttlSeconds, DEFAULT_TTL_SECONDS));
    this._tagCacheTtlMs = typeof options.tagCacheTtlMs === "number" && options.tagCacheTtlMs >= 0 ? options.tagCacheTtlMs : DEFAULT_TAG_CACHE_TTL_MS;
    this._maxMemoryCacheSize = typeof options.maxMemoryCacheSize === "number" && options.maxMemoryCacheSize >= 0 ? options.maxMemoryCacheSize : DEFAULT_MAX_MEMORY_CACHE_SIZE;
    this._maxTagCacheEntries =
      typeof options.maxTagCacheEntries === "number" &&
      Number.isFinite(options.maxTagCacheEntries) &&
      options.maxTagCacheEntries > 0
        ? Math.floor(options.maxTagCacheEntries)
        : DEFAULT_MAX_TAG_CACHE_ENTRIES;

    this._memoryStore = new Map();
    this._memorySizes = new Map();
    this._currentMemorySize = 0;
    this._tagCache = new Map();
    this._tagCacheOrder = 0;
    this._evictedExpiredWatermark = 0;
    this._evictedStaleWatermark = 0;
  }

  _resolveCache() {
    if (this._explicitCache) return this._explicitCache;
    if (typeof globalThis.caches === "object" && globalThis.caches !== null && globalThis.caches.default) {
      return globalThis.caches.default;
    }
    return null;
  }

  _resolveExecutionContext() {
    if (this._getExecutionContext) {
      try {
        const ctx = this._getExecutionContext();
        if (ctx) return ctx;
      } catch {
        // Fall through to global bridge or constructor ctx.
      }
    }
    const bridged = globalThis[CLOUDFLARE_CONTEXT_SYMBOL]?.ctx;
    return bridged ?? this._ctx ?? null;
  }

  _registerBackground(promise) {
    const safePromise = Promise.resolve(promise).catch(() => {});
    const ctx = this._resolveExecutionContext();
    if (ctx && typeof ctx.waitUntil === "function") {
      ctx.waitUntil(safePromise);
    }
    return safePromise;
  }

  _entryUrl(key) {
    return `${this.cacheOrigin}/${this.pathPrefix}entry/${sha256Hex(key)}`;
  }

  _tagUrl(tag) {
    return `${this.cacheOrigin}/${this.pathPrefix}tag/${sha256Hex(tag)}`;
  }

  _deleteMemoryEntry(key) {
    const existingSize = this._memorySizes.get(key);
    if (existingSize !== undefined) {
      this._currentMemorySize = Math.max(0, this._currentMemorySize - existingSize);
      this._memorySizes.delete(key);
    }
    this._memoryStore.delete(key);
  }

  _getMemoryEntry(key) {
    const entry = this._memoryStore.get(key);
    if (!entry) return null;
    // Refresh LRU position.
    this._memoryStore.delete(key);
    this._memoryStore.set(key, entry);
    return entry;
  }

  _setMemoryEntry(key, entry) {
    if (this._maxMemoryCacheSize <= 0) return;
    const size = estimateEntrySize(entry);
    if (size > this._maxMemoryCacheSize) {
      this._deleteMemoryEntry(key);
      return;
    }
    this._deleteMemoryEntry(key);
    this._memoryStore.set(key, entry);
    this._memorySizes.set(key, size);
    this._currentMemorySize += size;
    this._evictLru();
  }

  _evictLru() {
    while (this._currentMemorySize > this._maxMemoryCacheSize && this._memoryStore.size > 0) {
      const oldestKey = this._memoryStore.keys().next().value;
      if (oldestKey === undefined) break;
      this._deleteMemoryEntry(oldestKey);
    }
  }

  async _readCacheText(url) {
    const cache = this._resolveCache();
    if (!cache || typeof Request === "undefined") return null;
    try {
      const response = await cache.match(new Request(url, { method: "GET" }));
      if (!response) return null;
      return await response.text();
    } catch {
      return null;
    }
  }

  _writeCacheText(url, body, ttlSeconds) {
    const cache = this._resolveCache();
    if (!cache || typeof Request === "undefined" || typeof Response === "undefined") {
      return Promise.resolve();
    }
    try {
      const req = new Request(url, { method: "GET" });
      const res = new Response(body, {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": `public, max-age=${clampTtlSeconds(ttlSeconds, this.ttlSeconds)}`,
        },
      });
      return this._registerBackground(cache.put(req, res));
    } catch {
      return Promise.resolve();
    }
  }

  _deleteCacheEntryInBackground(url) {
    const cache = this._resolveCache();
    if (!cache || typeof Request === "undefined") return;
    try {
      this._registerBackground(cache.delete(new Request(url, { method: "GET" })));
    } catch {
      // Best-effort cleanup.
    }
  }

  _applyMarkerToMemoryStore(tag, marker, now) {
    if (!hasTagMarkerData(marker) || this._memoryStore.size === 0) return;
    const { stale, expired } = marker;
    const pending = stale !== undefined && expired !== undefined && expired > now;
    const hasHardExpired = expired !== undefined && (Number.isNaN(expired) || !pending);
    const hasStale = stale !== undefined && Number.isFinite(stale);

    for (const [key, entry] of this._memoryStore) {
      if (!entry.tags.includes(tag)) continue;
      if (hasHardExpired && (Number.isNaN(expired) || expired >= entry.lastModified)) {
        this._deleteMemoryEntry(key);
        this._deleteCacheEntryInBackground(this._entryUrl(key));
        continue;
      }
      if (hasStale && stale > entry.lastModified) {
        const forcedRevalidateAt = stale - 1;
        entry.revalidateAt =
          entry.revalidateAt === null
            ? forcedRevalidateAt
            : Math.min(entry.revalidateAt, forcedRevalidateAt);
        if (expired !== undefined && Number.isFinite(expired)) {
          entry.expireAt =
            entry.expireAt === null ? expired : Math.min(entry.expireAt, expired);
        }
      }
    }
  }

  _advanceEvictedWatermarks(marker, now) {
    if (!hasTagMarkerData(marker)) return;
    const { stale, expired } = marker;
    if (expired !== undefined) {
      if (Number.isNaN(expired)) {
        this._evictedExpiredWatermark = Math.max(this._evictedExpiredWatermark, now);
      } else if (stale !== undefined && expired > now) {
        // Pending stale-with-expiry marker evicted before its deadline: fail closed
        // for entries at or before the invalidation timestamp without poisoning
        // future cache writes.
        const cutoff = Number.isFinite(stale) ? Math.min(stale, now) : now;
        this._evictedExpiredWatermark = Math.max(this._evictedExpiredWatermark, cutoff);
      } else {
        const cutoff = Math.min(expired, now);
        this._evictedExpiredWatermark = Math.max(this._evictedExpiredWatermark, cutoff);
      }
    }
    if (stale !== undefined && Number.isFinite(stale)) {
      this._evictedStaleWatermark = Math.max(this._evictedStaleWatermark, Math.min(stale, now));
    }
  }

  _evictTagRecord(tagCache, tag, record, now) {
    tagCache.delete(tag);
    if (hasTagMarkerData(record?.marker)) {
      this._applyMarkerToMemoryStore(tag, record.marker, now);
      this._advanceEvictedWatermarks(record.marker, now);
    }
  }

  _setTagCacheEntry(tagCache, tag, record, protectedTags = null) {
    const incomingHasMarker = hasTagMarkerData(record?.marker);
    const existing = tagCache.get(tag);

    // Never evict an active invalidation marker just to cache an empty
    // no-marker record (which only avoids a future L2 lookup).
    if (!incomingHasMarker && !existing && tagCache.size >= this._maxTagCacheEntries) {
      const now = Date.now();
      let freed = false;
      for (const [candidateTag, candidateRecord] of tagCache) {
        if (protectedTags?.has(candidateTag)) continue;
        if (!hasTagMarkerData(candidateRecord.marker)) {
          tagCache.delete(candidateTag);
          freed = true;
          break;
        }
      }
      if (!freed) {
        const markerCutoff = now - this.tagMarkerTtlSeconds * 1000;
        for (const [candidateTag, candidateRecord] of tagCache) {
          if (protectedTags?.has(candidateTag)) continue;
          const markerTs = Math.max(
            Number.isFinite(candidateRecord.marker?.expired) ? candidateRecord.marker.expired : 0,
            Number.isFinite(candidateRecord.marker?.stale) ? candidateRecord.marker.stale : 0,
            candidateRecord.fetchedAt ?? 0
          );
          if (markerTs < markerCutoff) {
            this._evictTagRecord(tagCache, candidateTag, candidateRecord, now);
            freed = true;
            break;
          }
        }
      }
      if (!freed) {
        for (const [candidateTag, candidateRecord] of tagCache) {
          if (!hasTagMarkerData(candidateRecord.marker)) {
            tagCache.delete(candidateTag);
            freed = true;
            break;
          }
        }
      }
      if (!freed) {
        return;
      }
    }

    tagCache.delete(tag);
    tagCache.set(tag, record);
    this._evictTagCache(tagCache, protectedTags, tag);
  }

  _evictTagCache(tagCache, protectedTags = null, keepTag = null) {
    if (tagCache.size <= this._maxTagCacheEntries) return;

    const now = Date.now();

    // Pass 1: evict oldest unprotected empty (no-marker) records first; dropping
    // them only triggers a future L2 lookup and never loses invalidation state.
    for (const [tag, record] of tagCache) {
      if (tagCache.size <= this._maxTagCacheEntries) return;
      if (tag === keepTag || protectedTags?.has(tag)) continue;
      if (!hasTagMarkerData(record.marker)) {
        tagCache.delete(tag);
      }
    }

    if (tagCache.size <= this._maxTagCacheEntries) return;
    // Pass 2: evict unprotected markers older than tagMarkerTtlSeconds, folding
    // them into fail-closed watermarks and purging matching L1 entries.
    const markerCutoff = now - this.tagMarkerTtlSeconds * 1000;
    for (const [tag, record] of tagCache) {
      if (tagCache.size <= this._maxTagCacheEntries) return;
      if (tag === keepTag || protectedTags?.has(tag)) continue;
      const markerTs = Math.max(
        Number.isFinite(record.marker?.expired) ? record.marker.expired : 0,
        Number.isFinite(record.marker?.stale) ? record.marker.stale : 0,
        record.fetchedAt ?? 0
      );
      if (markerTs < markerCutoff) {
        this._evictTagRecord(tagCache, tag, record, now);
      }
    }

    if (tagCache.size <= this._maxTagCacheEntries) return;
    // Pass 3: evict oldest unprotected active markers with fail-closed
    // enforcement so retained L1/L2 entries can never be served fresh if L2
    // lacks or dropped the marker.
    for (const [tag, record] of tagCache) {
      if (tagCache.size <= this._maxTagCacheEntries) return;
      if (tag === keepTag || protectedTags?.has(tag)) continue;
      this._evictTagRecord(tagCache, tag, record, now);
    }

    if (tagCache.size <= this._maxTagCacheEntries) return;
    // Pass 4a: enforce the strict cap even when a single batch has more
    // protected tags than maxTagCacheEntries — drop empty protected records first.
    for (const [tag, record] of tagCache) {
      if (tagCache.size <= this._maxTagCacheEntries) return;
      if (tag === keepTag) continue;
      if (!hasTagMarkerData(record.marker)) {
        tagCache.delete(tag);
      }
    }

    if (tagCache.size <= this._maxTagCacheEntries) return;
    // Pass 4b: evict oldest protected active markers with fail-closed
    // enforcement so _tagCache.size never exceeds _maxTagCacheEntries.
    for (const [tag, record] of tagCache) {
      if (tagCache.size <= this._maxTagCacheEntries) return;
      if (tag === keepTag) continue;
      this._evictTagRecord(tagCache, tag, record, now);
    }
  }

  async _primeTagCache(tags) {
    if (tags.length === 0) return;
    const cache = this._resolveCache();
    if (!cache) return;
    const tagCache = this._tagCache;
    const now = Date.now();
    const protectedTags = new Set(tags);
    const missing = [];
    for (const tag of tags) {
      const cached = tagCache.get(tag);
      if (cached && now - cached.fetchedAt < this._tagCacheTtlMs) {
        tagCache.delete(tag);
        tagCache.set(tag, cached);
      } else {
        missing.push(tag);
      }
    }
    if (missing.length === 0) return;
    const order = ++this._tagCacheOrder;
    const results = await Promise.all(
      missing.map(async (tag) => [tag, await this._readCacheText(this._tagUrl(tag))])
    );
    for (const [tag, raw] of results) {
      const current = tagCache.get(tag);
      if (current && current.order >= order) continue;
      const parsedMarker = parseTagMarker(raw);
      const mergedMarker = current
        ? mergeTagMarkers(current.marker, parsedMarker, now)
        : parsedMarker;
      this._setTagCacheEntry(
        tagCache,
        tag,
        {
          marker: mergedMarker,
          fetchedAt: now,
          order,
        },
        protectedTags
      );
    }
  }

  _hasRevalidatedTag(tags, lastModified, requireFresh = false) {
    if (tags.length === 0) return false;
    if (this._evictedExpiredWatermark > 0 && lastModified <= this._evictedExpiredWatermark) {
      return true;
    }
    const now = Date.now();
    for (const tag of tags) {
      const cached = this._tagCache.get(tag);
      if (cached?.marker?.expired === undefined) continue;
      if (requireFresh && now - cached.fetchedAt >= this._tagCacheTtlMs) continue;
      const { stale, expired } = cached.marker;
      const pending = stale !== undefined && expired > now;
      if (Number.isNaN(expired) || (expired >= lastModified && !pending)) return true;
    }
    return false;
  }

  _hasStaleTag(tags, lastModified) {
    if (tags.length === 0) return false;
    if (this._evictedStaleWatermark > 0 && lastModified < this._evictedStaleWatermark) {
      return true;
    }
    for (const tag of tags) {
      const stale = this._tagCache.get(tag)?.marker?.stale;
      if (stale !== undefined && stale > lastModified) return true;
    }
    return false;
  }

  async get(key, ctx) {
    const entryUrl = this._entryUrl(key);
    const softTags = validUniqueTags(readStringArrayField(ctx, "softTags"));
    let entry = this._getMemoryEntry(key);
    let softTagCache = this._tagCache;
    let softTagPrime = null;

    if (!entry) {
      softTagPrime = this._primeTagCache(softTags);
      if (softTags.length > 0) {
        this._registerBackground(softTagPrime);
      }
      const raw = await this._readCacheText(entryUrl);
      if (!raw) return null;
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        this._deleteCacheEntryInBackground(entryUrl);
        return null;
      }
      const validated = validateCacheEntry(parsed);
      if (!validated) {
        this._deleteCacheEntryInBackground(entryUrl);
        return null;
      }
      let restoredValue = null;
      if (validated.value !== null) {
        restoredValue = restoreArrayBuffers(validated.value);
        if (!restoredValue) {
          this._deleteCacheEntryInBackground(entryUrl);
          return null;
        }
      }
      entry = { ...validated, value: restoredValue };
      this._setMemoryEntry(key, entry);
    }

    const entryTags = validUniqueTags(entry.tags);
    if (this._hasRevalidatedTag(entryTags, entry.lastModified, true)) {
      this._deleteMemoryEntry(key);
      this._deleteCacheEntryInBackground(entryUrl);
      return null;
    }

    const tagsToPrime = [...new Set([...softTags, ...entryTags])];
    if (softTagPrime) {
      await softTagPrime;
      while (softTagCache !== this._tagCache) {
        softTagCache = this._tagCache;
        await this._primeTagCache(softTags);
      }
    }
    if (tagsToPrime.length > 0) {
      await this._primeTagCache(tagsToPrime);
      while (softTagCache !== this._tagCache) {
        softTagCache = this._tagCache;
        await this._primeTagCache(tagsToPrime);
      }
    }

    if (this._hasRevalidatedTag(entryTags, entry.lastModified)) {
      this._deleteMemoryEntry(key);
      this._deleteCacheEntryInBackground(entryUrl);
      return null;
    }
    if (this._hasRevalidatedTag(softTags, entry.lastModified)) return null;

    const now = Date.now();
    if (entry.expireAt !== null && entry.expireAt !== undefined && now > entry.expireAt) {
      this._deleteMemoryEntry(key);
      this._deleteCacheEntryInBackground(entryUrl);
      return null;
    }

    const hasStaleTag = this._hasStaleTag([...entryTags, ...softTags], entry.lastModified);
    const requestedRevalidate = readPositiveNumberField(ctx, "revalidate");
    const requestedRevalidateAt =
      requestedRevalidate === undefined ? null : entry.lastModified + requestedRevalidate * 1000;

    if (
      hasStaleTag ||
      (entry.revalidateAt !== null && now > entry.revalidateAt) ||
      (requestedRevalidateAt !== null && now > requestedRevalidateAt)
    ) {
      return {
        lastModified: entry.lastModified,
        value: entry.value,
        cacheState: "stale",
        cacheControl: entry.cacheControl,
      };
    }

    return {
      lastModified: entry.lastModified,
      value: entry.value,
      cacheControl: entry.cacheControl,
    };
  }

  set(key, data, ctx) {
    const tagSet = new Set();
    if (data && "tags" in data && Array.isArray(data.tags)) {
      for (const t of data.tags) {
        const valid = validateTag(t);
        if (valid) tagSet.add(valid);
      }
    }
    if (ctx && "tags" in ctx && Array.isArray(ctx.tags)) {
      for (const t of ctx.tags) {
        const valid = validateTag(t);
        if (valid) tagSet.add(valid);
      }
    }
    const tags = [...tagSet];

    let effectiveRevalidate = readCacheControlRevalidate(ctx);
    const effectiveExpire = readCacheControlNumber(ctx, "expire");
    const effectiveStale = readCacheControlNumber(ctx, "stale");
    if (data && "revalidate" in data && typeof data.revalidate === "number") {
      effectiveRevalidate = data.revalidate;
    } else if (data && "revalidate" in data && data.revalidate === false) {
      effectiveRevalidate ??= false;
    }
    if (effectiveRevalidate === 0) return Promise.resolve();

    const now = readCacheTimestamp(ctx, Date.now());
    const revalidateAt =
      typeof effectiveRevalidate === "number" && effectiveRevalidate > 0 && Number.isFinite(effectiveRevalidate)
        ? now + effectiveRevalidate * 1000
        : null;
    const expireAt =
      typeof effectiveExpire === "number" && effectiveExpire > 0 && Number.isFinite(effectiveExpire)
        ? now + effectiveExpire * 1000
        : null;

    const hasCacheControl = typeof effectiveRevalidate === "number" || effectiveRevalidate === false;
    const memoryCacheControl = hasCacheControl
      ? {
          revalidate: effectiveRevalidate === false ? Infinity : effectiveRevalidate,
          ...(effectiveExpire === undefined ? {} : { expire: effectiveExpire }),
          ...(effectiveStale === undefined ? {} : { stale: effectiveStale }),
        }
      : undefined;
    const storedCacheControl = hasCacheControl
      ? {
          revalidate:
            effectiveRevalidate === false || !Number.isFinite(effectiveRevalidate)
              ? false
              : effectiveRevalidate,
          ...(effectiveExpire === undefined ? {} : { expire: toStoredLifetime(effectiveExpire) }),
          ...(effectiveStale === undefined ? {} : { stale: toStoredLifetime(effectiveStale) }),
        }
      : undefined;

    const memoryEntry = {
      value: data ?? null,
      tags,
      lastModified: now,
      revalidateAt,
      expireAt,
      ...(memoryCacheControl === undefined ? {} : { cacheControl: memoryCacheControl }),
    };
    this._setMemoryEntry(key, memoryEntry);

    const storedEntry = {
      value: data ? serializeForJSON(data) : null,
      tags,
      lastModified: now,
      revalidateAt,
      expireAt,
      ...(storedCacheControl === undefined ? {} : { cacheControl: storedCacheControl }),
    };

    let storageTtlSeconds = this.ttlSeconds;
    if (typeof effectiveExpire === "number" && Number.isFinite(effectiveExpire) && effectiveExpire > 0) {
      storageTtlSeconds = clampTtlSeconds(effectiveExpire, this.ttlSeconds);
    } else if (
      typeof effectiveRevalidate === "number" &&
      Number.isFinite(effectiveRevalidate) &&
      effectiveRevalidate * 2 > this.ttlSeconds
    ) {
      storageTtlSeconds = clampTtlSeconds(effectiveRevalidate * 2, this.ttlSeconds);
    }

    return this._writeCacheText(this._entryUrl(key), JSON.stringify(storedEntry), storageTtlSeconds);
  }

  async revalidateTag(tags, durations) {
    const tagList = Array.isArray(tags) ? tags : [tags];
    const validTags = validUniqueTags(tagList);
    if (validTags.length === 0) return;

    const now = Date.now();
    const staleMode = isStaleTagInvalidation(durations);
    const markers = await Promise.all(
      validTags.map(async (tag) => {
        const tagUrl = this._tagUrl(tag);
        if (!staleMode) {
          const marker = { expired: now };
          await this._writeCacheText(tagUrl, JSON.stringify(marker), this.tagMarkerTtlSeconds);
          return marker;
        }
        let expired;
        if (durations?.expire !== undefined) {
          expired = now + durations.expire * 1000;
        } else {
          const existingMarker = this._tagCache.get(tag)?.marker;
          const remoteRaw = await this._readCacheText(tagUrl);
          const baseMarker =
            remoteRaw !== null
              ? mergeTagMarkers(existingMarker, parseTagMarker(remoteRaw), now)
              : existingMarker;
          expired = baseMarker?.expired;
        }
        const marker = {
          stale: now,
          ...(expired !== undefined && Number.isFinite(expired) ? { expired } : {}),
        };
        await this._writeCacheText(tagUrl, JSON.stringify(marker), this.tagMarkerTtlSeconds);
        return marker;
      })
    );

    const order = ++this._tagCacheOrder;
    const protectedTags = new Set(validTags);
    validTags.forEach((tag, index) => {
      const marker = markers[index];
      this._applyMarkerToMemoryStore(tag, marker, now);
      this._setTagCacheEntry(
        this._tagCache,
        tag,
        {
          marker,
          fetchedAt: now,
          order,
        },
        protectedTags
      );
    });
  }

  resetRequestCache() {
    const preserved = new Map();
    for (const [tag, record] of this._tagCache) {
      if (hasTagMarkerData(record.marker)) {
        preserved.set(tag, {
          ...record,
          fetchedAt: 0,
        });
      }
    }
    this._tagCache = preserved;
  }
}

export function createWorkersCacheApiHandler({ options } = {}) {
  return new WorkersCacheApiHandler(options);
}

export default createWorkersCacheApiHandler;

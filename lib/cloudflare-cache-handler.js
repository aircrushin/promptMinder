import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";

const MIN_CACHE_TTL_SECONDS = 60;
const MAX_CACHE_TTL_SECONDS = 31536000;
const DEFAULT_TTL_SECONDS = 60 * 60 * 24 * 7;
// Workers Cache API (`caches.default`) is PoP-local and free (zero KV quota),
// so default to live PoP metadata checks with zero cross-handler L1 stale window.
const DEFAULT_TAG_CACHE_TTL_MS = 0;
const DEFAULT_MAX_MEMORY_CACHE_SIZE = 16 * 1024 * 1024;
const DEFAULT_MAX_TAG_CACHE_ENTRIES = 2048;
const REVOCATION_FENCE_TTL_MS = 60 * 1000;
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
  return marker !== undefined &&
    (marker.expired !== undefined || marker.stale !== undefined || marker.revokingUntil !== undefined);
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
    return {
      expired: Number.NaN,
      ...(typeof existing.revokingUntil === "number" || typeof incoming.revokingUntil === "number"
        ? { revokingUntil: Math.max(existing.revokingUntil ?? 0, incoming.revokingUntil ?? 0) }
        : {}),
    };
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

  const clearsRevocation =
    typeof existing.revokingUntil === "number" && incoming.revokingUntil === null;
  const revokingUntil = clearsRevocation
    ? null
    : typeof existing.revokingUntil === "number"
      ? existing.revokingUntil
      : typeof incoming.revokingUntil === "number"
        ? incoming.revokingUntil
        : incoming.revokingUntil === null
          ? null
          : undefined;

  return {
    ...(stale === undefined ? {} : { stale }),
    ...(expired === undefined ? {} : { expired }),
    ...(revokingUntil === undefined ? {} : { revokingUntil }),
  };
}

function generateEpochId() {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

function parseEpochRecord(raw) {
  if (raw === null || raw === undefined) return null;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isUnknownRecord(parsed)) return null;
  if (typeof parsed.epoch !== "string" || parsed.epoch.length === 0) return null;
  return parsed.epoch;
}

function isTagMarkerAtLeast(actual, expected, now) {
  if (!hasTagMarkerData(expected)) return true;
  if (!hasTagMarkerData(actual)) return false;
  if (typeof expected.revokingUntil === "number" &&
      (typeof actual.revokingUntil !== "number" || actual.revokingUntil < expected.revokingUntil)) {
    return false;
  }
  if (Number.isNaN(actual.expired)) return true;
  if (Number.isNaN(expected.expired)) return false;

  const expectedHard = isMarkerHardExpired(expected, now);
  const actualHard = isMarkerHardExpired(actual, now);

  if (expectedHard) {
    if (!actualHard || actual.expired < expected.expired) {
      return false;
    }
  } else if (expected.expired !== undefined) {
    if (actualHard) {
      const staleThreshold = expected.stale ?? now;
      if (actual.expired < staleThreshold) {
        return false;
      }
    } else if (actual.expired === undefined || actual.expired > expected.expired) {
      return false;
    }
  }

  if (expected.stale !== undefined) {
    const coveredByHardExpiry = actualHard && actual.expired >= expected.stale;
    if (!coveredByHardExpiry && (actual.stale === undefined || actual.stale < expected.stale)) {
      return false;
    }
  }

  return true;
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
  const { stale, expired, revokingUntil } = parsed;
  if (
    (stale === undefined && expired === undefined && revokingUntil === undefined) ||
    (stale !== undefined && typeof stale !== "number") ||
    (expired !== undefined && typeof expired !== "number") ||
    (revokingUntil !== undefined && revokingUntil !== null && typeof revokingUntil !== "number")
  ) {
    return { expired: Number.NaN };
  }
  return {
    ...(stale === undefined ? {} : { stale }),
    ...(expired === undefined ? {} : { expired }),
    ...(revokingUntil === undefined ? {} : { revokingUntil }),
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
  if (
    raw.l2Epoch !== undefined &&
    raw.l2Epoch !== null &&
    (typeof raw.l2Epoch !== "string" || raw.l2Epoch.length === 0)
  ) {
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
    l2Epoch: typeof raw.l2Epoch === "string" && raw.l2Epoch.length > 0 ? raw.l2Epoch : null,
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
 * When an L2 Cache API is present, L1 entries must be anchored to a verified
 * L2 epoch so no-op or failing Cache APIs fail closed rather than serving
 * uninvalidatable L1-only entries across handlers in the same PoP.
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
    this._evictedRevocationUntil = 0;
    this._epochInitPromise = null;
    this._writeSeq = 0;
    this._latestKeyWriteSeq = new Map();
  }

  _resolveCache() {
    if (this._explicitCache) return this._explicitCache;
    if (typeof globalThis.caches === "object" && globalThis.caches !== null && globalThis.caches.default) {
      return globalThis.caches.default;
    }
    return null;
  }

  _hasL2Cache() {
    return Boolean(
      this._resolveCache() &&
        typeof Request !== "undefined" &&
        typeof Response !== "undefined"
    );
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

  _revocationUrl(tag) {
    return `${this.cacheOrigin}/${this.pathPrefix}revocation/${sha256Hex(tag)}`;
  }

  _epochUrl() {
    return `${this.cacheOrigin}/${this.pathPrefix}epoch`;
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

  async _readCacheTextWithStatus(url) {
    const cache = this._resolveCache();
    if (!cache || typeof Request === "undefined") {
      return { ok: true, value: null };
    }
    try {
      const response = await cache.match(new Request(url, { method: "GET" }));
      if (!response) return { ok: true, value: null };
      return { ok: true, value: await response.text() };
    } catch {
      return { ok: false, value: null };
    }
  }

  async _readCacheText(url) {
    const result = await this._readCacheTextWithStatus(url);
    return result.value;
  }

  async _putCacheText(url, body, ttlSeconds) {
    const cache = this._resolveCache();
    if (!cache || typeof Request === "undefined" || typeof Response === "undefined") {
      return false;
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
      await cache.put(req, res);
      return true;
    } catch {
      return false;
    }
  }

  async _deleteCacheEntry(url) {
    const cache = this._resolveCache();
    if (!cache || typeof Request === "undefined") return false;
    try {
      return Boolean(await cache.delete(new Request(url, { method: "GET" })));
    } catch {
      return false;
    }
  }

  _deleteCacheEntryInBackground(url) {
    this._registerBackground(this._deleteCacheEntry(url));
  }

  async _readL2EpochWithStatus() {
    const result = await this._readCacheTextWithStatus(this._epochUrl());
    if (!result.ok) {
      return { ok: false, epoch: null };
    }
    return { ok: true, epoch: parseEpochRecord(result.value) };
  }

  async _readL2Epoch() {
    const result = await this._readL2EpochWithStatus();
    return result.epoch;
  }

  async _ensureL2Epoch() {
    const existing = await this._readL2Epoch();
    if (existing) {
      return existing;
    }

    if (this._epochInitPromise) {
      return this._epochInitPromise;
    }

    const initPromise = (async () => {
      const current = await this._readL2Epoch();
      if (current) {
        return current;
      }

      const candidate = generateEpochId();
      const wrote = await this._putCacheText(
        this._epochUrl(),
        JSON.stringify({ epoch: candidate }),
        MAX_CACHE_TTL_SECONDS
      );
      if (!wrote) return null;

      // Verify persistence so no-op caches (e.g. workers.dev) fail closed
      // instead of retaining unanchored L1-only entries, and concurrent
      // cold-start writers converge on the winning L2 epoch.
      return await this._readL2Epoch();
    })();

    this._epochInitPromise = initPromise;
    try {
      return await initPromise;
    } finally {
      if (this._epochInitPromise === initPromise) {
        this._epochInitPromise = null;
      }
    }
  }

  async _invalidateL2Epoch() {
    if (!this._hasL2Cache()) {
      return true;
    }

    const epochUrl = this._epochUrl();
    const beforeDelete = await this._readL2EpochWithStatus();
    const deleted = await this._deleteCacheEntry(epochUrl);
    const afterDelete = await this._readL2EpochWithStatus();
    if (deleted && afterDelete.ok) {
      if (afterDelete.epoch === null) {
        return true;
      }
      if (
        beforeDelete.ok &&
        beforeDelete.epoch !== null &&
        afterDelete.epoch !== beforeDelete.epoch
      ) {
        return true;
      }
    }

    const previousEpoch =
      afterDelete.ok && afterDelete.epoch !== null
        ? afterDelete.epoch
        : beforeDelete.ok
          ? beforeDelete.epoch
          : null;
    let nextEpoch = generateEpochId();
    if (previousEpoch && nextEpoch === previousEpoch) {
      nextEpoch = `${nextEpoch}-${Date.now().toString(36)}`;
    }
    const rotated = await this._putCacheText(
      epochUrl,
      JSON.stringify({ epoch: nextEpoch }),
      MAX_CACHE_TTL_SECONDS
    );
    if (!rotated) {
      return false;
    }

    const afterRotate = await this._readL2EpochWithStatus();
    if (!afterRotate.ok || afterRotate.epoch === null) {
      return false;
    }
    if (previousEpoch !== null) {
      return afterRotate.epoch !== previousEpoch;
    }
    return afterRotate.epoch === nextEpoch;
  }

  async _persistEntryToL2(key, memoryEntry, storedEntry, storageTtlSeconds, writeSeq) {
    try {
      if (!this._hasL2Cache()) {
        return;
      }
      const epoch = await this._ensureL2Epoch();
      if (this._latestKeyWriteSeq.get(key) !== writeSeq) {
        return;
      }
      if (!epoch) {
        // L2 cannot persist/verify an epoch (e.g. no-op workers.dev Cache API
        // or throwing Cache API). Refuse to retain an unanchored L1-only entry
        // because another handler in the same PoP cannot invalidate it.
        this._deleteMemoryEntry(key);
        return;
      }
      const tagPrime = await this._primeTagCache(storedEntry.tags);
      if (!tagPrime.ok || this._hasRevalidatedTag(storedEntry.tags, storedEntry.lastModified)) {
        this._deleteMemoryEntry(key);
        return;
      }
      const entryWithEpoch = { ...storedEntry, l2Epoch: epoch };
      const wrote = await this._putCacheText(
        this._entryUrl(key),
        JSON.stringify(entryWithEpoch),
        storageTtlSeconds
      );
      if (this._latestKeyWriteSeq.get(key) !== writeSeq) {
        if (wrote && this._hasRevalidatedTag(storedEntry.tags, storedEntry.lastModified)) {
          this._deleteCacheEntryInBackground(this._entryUrl(key));
        }
        return;
      }
      if (!wrote) {
        this._deleteMemoryEntry(key);
        this._deleteCacheEntryInBackground(this._entryUrl(key));
        return;
      }
      if (this._hasRevalidatedTag(storedEntry.tags, storedEntry.lastModified)) {
        this._deleteMemoryEntry(key);
        this._deleteCacheEntryInBackground(this._entryUrl(key));
        return;
      }
      memoryEntry.l2Epoch = epoch;
      this._setMemoryEntry(key, memoryEntry);
    } finally {
      if (this._latestKeyWriteSeq.get(key) === writeSeq) {
        this._latestKeyWriteSeq.delete(key);
      }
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
    const { stale, expired, revokingUntil } = marker;
    if (typeof revokingUntil === "number") {
      this._evictedRevocationUntil = Infinity;
    }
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
    if (tags.length === 0) return { ok: true };
    const cache = this._resolveCache();
    if (!cache) return { ok: true };
    const tagCache = this._tagCache;
    const now = Date.now();
    const protectedTags = new Set(tags);
    const missing = [];
    for (const tag of tags) {
      const cached = tagCache.get(tag);
      if (cached && this._tagCacheTtlMs > 0 && now - cached.fetchedAt < this._tagCacheTtlMs) {
        tagCache.delete(tag);
        tagCache.set(tag, cached);
      } else {
        missing.push(tag);
      }
    }
    if (missing.length === 0) return { ok: true };
    const order = ++this._tagCacheOrder;
    const results = await Promise.all(
      missing.map(async (tag) => [
        tag,
        await this._readCacheTextWithStatus(this._tagUrl(tag)),
        await this._readCacheTextWithStatus(this._revocationUrl(tag)),
      ])
    );
    let allOk = true;
    for (const [tag, readResult, fenceResult] of results) {
      if (!readResult.ok || !fenceResult.ok) {
        allOk = false;
        continue;
      }
      const current = tagCache.get(tag);
      if (current && current.order >= order) continue;
      const parsedMarker = parseTagMarker(readResult.value);
      const parsedFence = parseTagMarker(fenceResult.value);
      let mergedMarker = current
        ? mergeTagMarkers(current.marker, parsedMarker, now)
        : parsedMarker;
      mergedMarker = mergeTagMarkers(mergedMarker, parsedFence, now);
      if (!hasTagMarkerData(mergedMarker) && this._tagCacheTtlMs <= 0) {
        if (current && !hasTagMarkerData(current.marker)) {
          tagCache.delete(tag);
        }
        continue;
      }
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
    return { ok: allOk };
  }

  _hasRevalidatedTag(tags, lastModified, requireFresh = false) {
    if (tags.length === 0) return false;
    const now = Date.now();
    if (this._evictedRevocationUntil === Infinity) return true;
    if (this._evictedExpiredWatermark > 0 && lastModified <= this._evictedExpiredWatermark) {
      return true;
    }
    for (const tag of tags) {
      const cached = this._tagCache.get(tag);
      if (typeof cached?.marker?.revokingUntil === "number") return true;
      if (cached?.marker?.expired === undefined) continue;
      if (requireFresh && (this._tagCacheTtlMs <= 0 || now - cached.fetchedAt >= this._tagCacheTtlMs)) {
        continue;
      }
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
    const hasL2Cache = this._hasL2Cache();
    const entryUrl = this._entryUrl(key);
    const softTags = validUniqueTags(readStringArrayField(ctx, "softTags"));
    let entry = this._getMemoryEntry(key);
    if (entry && hasL2Cache && entry.l2Epoch === null) {
      // Defense in depth: never serve an unanchored L1-only entry when an L2
      // Cache API is present, because another handler in the same PoP cannot
      // confirm epoch-based invalidation for it.
      this._deleteMemoryEntry(key);
      entry = null;
    }
    const fromL2 = !entry;
    let softTagCache = this._tagCache;
    let softTagPrime = null;

    if (fromL2) {
      softTagPrime = this._primeTagCache(softTags);
      if (softTags.length > 0) {
        this._registerBackground(softTagPrime);
      }
      const [rawResult, epochResult] = await Promise.all([
        this._readCacheTextWithStatus(entryUrl),
        this._readL2EpochWithStatus(),
      ]);
      const raw = rawResult.value;
      const currentEpoch = epochResult.epoch;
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
      if (!epochResult.ok) {
        return null;
      }
      if (!validated.l2Epoch || !currentEpoch || validated.l2Epoch !== currentEpoch) {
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
    }

    const entryTags = validUniqueTags(entry.tags);
    if (this._hasRevalidatedTag(entryTags, entry.lastModified, true)) {
      this._deleteMemoryEntry(key);
      this._deleteCacheEntryInBackground(entryUrl);
      return null;
    }

    const tagsToPrime = [...new Set([...softTags, ...entryTags])];
    const softTagSet = new Set(softTags);
    let tagsVerified = true;
    let latestEpochResult = null;

    if (softTagPrime) {
      const softResult = await softTagPrime;
      tagsVerified = softResult.ok;
      const entryOnlyTags = entryTags.filter((tag) => !softTagSet.has(tag));
      if (entryOnlyTags.length > 0) {
        const entryPrime = await this._primeTagCache(entryOnlyTags);
        tagsVerified = tagsVerified && entryPrime.ok;
      }
    } else {
      const shouldVerifyL1Epoch = hasL2Cache || entry.l2Epoch !== null;
      const [primeResult, l1EpochResult] = await Promise.all([
        tagsToPrime.length > 0 ? this._primeTagCache(tagsToPrime) : Promise.resolve({ ok: true }),
        shouldVerifyL1Epoch ? this._readL2EpochWithStatus() : Promise.resolve(null),
      ]);
      tagsVerified = primeResult.ok;
      latestEpochResult = l1EpochResult;
    }

    while (softTagCache !== this._tagCache) {
      softTagCache = this._tagCache;
      const shouldVerifyL1Epoch = hasL2Cache || entry.l2Epoch !== null;
      const [retryPrime, retryEpoch] = await Promise.all([
        tagsToPrime.length > 0 ? this._primeTagCache(tagsToPrime) : Promise.resolve({ ok: true }),
        shouldVerifyL1Epoch ? this._readL2EpochWithStatus() : Promise.resolve(null),
      ]);
      tagsVerified = retryPrime.ok;
      if (retryEpoch !== null) {
        latestEpochResult = retryEpoch;
      }
    }

    if (hasL2Cache || entry.l2Epoch !== null) {
      if (!entry.l2Epoch) {
        this._deleteMemoryEntry(key);
        return null;
      }
      if (latestEpochResult !== null) {
        if (!latestEpochResult.ok) {
          this._deleteMemoryEntry(key);
          return null;
        }
        if (!latestEpochResult.epoch || entry.l2Epoch !== latestEpochResult.epoch) {
          this._deleteMemoryEntry(key);
          this._deleteCacheEntryInBackground(entryUrl);
          return null;
        }
      }
    }

    if ((hasL2Cache || entry.l2Epoch !== null) && !tagsVerified) {
      this._deleteMemoryEntry(key);
      return null;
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

    if (fromL2) {
      this._setMemoryEntry(key, entry);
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
      l2Epoch: null,
      ...(memoryCacheControl === undefined ? {} : { cacheControl: memoryCacheControl }),
    };

    if (!this._hasL2Cache()) {
      if (this._hasRevalidatedTag(tags, now)) return Promise.resolve();
      this._setMemoryEntry(key, memoryEntry);
      return Promise.resolve();
    }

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

    const writeSeq = ++this._writeSeq;
    this._latestKeyWriteSeq.set(key, writeSeq);
    return this._registerBackground(
      this._persistEntryToL2(key, memoryEntry, storedEntry, storageTtlSeconds, writeSeq)
    );
  }

  async revalidateTag(tags, durations) {
    const tagList = Array.isArray(tags) ? tags : [tags];
    const validTags = validUniqueTags(tagList);
    if (validTags.length === 0) return;

    const now = Date.now();
    const staleMode = isStaleTagInvalidation(durations);
    const hasL2Cache = this._hasL2Cache();
    let anyWriteFailed = false;

    const markers = await Promise.all(
      validTags.map(async (tag) => {
        const tagUrl = this._tagUrl(tag);
        let marker;
        let skipL2Put = !hasL2Cache;
        if (!staleMode) {
          marker = {
            expired: now,
            ...(durations?.clearRevocation === true
              ? { revokingUntil: null }
              : durations?.revocation === true
                ? { revokingUntil: now + REVOCATION_FENCE_TTL_MS }
                : {}),
          };
        } else {
          let expired;
          if (durations?.expire !== undefined) {
            expired = now + durations.expire * 1000;
          } else {
            const existingMarker = this._tagCache.get(tag)?.marker;
            let baseMarker = existingMarker;
            if (hasL2Cache) {
              const remoteResult = await this._readCacheTextWithStatus(tagUrl);
              if (!remoteResult.ok) {
                anyWriteFailed = true;
                skipL2Put = true;
              } else if (remoteResult.value !== null) {
                baseMarker = mergeTagMarkers(
                  existingMarker,
                  parseTagMarker(remoteResult.value),
                  now
                );
              }
            }
            expired = baseMarker?.expired;
          }
          marker = {
            stale: now,
            ...(expired !== undefined && Number.isFinite(expired) ? { expired } : {}),
            ...(durations?.clearRevocation === true ? { revokingUntil: null } : {}),
          };
        }

        if (durations?.revocation !== true && durations?.clearRevocation !== true) {
          const localFence = this._tagCache.get(tag)?.marker?.revokingUntil;
          if (typeof localFence === "number") {
            marker.revokingUntil = localFence;
          }
          if (hasL2Cache) {
            const remoteResult = await this._readCacheTextWithStatus(tagUrl);
            if (!remoteResult.ok) {
              anyWriteFailed = true;
              skipL2Put = true;
            } else if (remoteResult.value !== null) {
              const remoteFence = parseTagMarker(remoteResult.value).revokingUntil;
              if (typeof remoteFence === "number") {
                marker.revokingUntil = Math.max(marker.revokingUntil ?? 0, remoteFence);
              }
            }
          }
        }

        if (durations?.revocation === true && !skipL2Put) {
          const fenceMarker = { revokingUntil: now + REVOCATION_FENCE_TTL_MS };
          const fenceWrote = await this._registerBackground(
            this._putCacheText(this._revocationUrl(tag), JSON.stringify(fenceMarker), this.tagMarkerTtlSeconds)
          );
          let fencePersisted = Boolean(fenceWrote);
          if (fencePersisted) {
            const fenceResult = await this._readCacheTextWithStatus(this._revocationUrl(tag));
            fencePersisted =
              fenceResult.ok &&
              fenceResult.value !== null &&
              isTagMarkerAtLeast(parseTagMarker(fenceResult.value), fenceMarker, now);
          }
          if (!fencePersisted) anyWriteFailed = true;
        }

        if (!skipL2Put) {
          const wrote = await this._registerBackground(
            this._putCacheText(tagUrl, JSON.stringify(marker), this.tagMarkerTtlSeconds)
          );
          let persisted = Boolean(wrote);
          if (persisted) {
            const verifyResult = await this._readCacheTextWithStatus(tagUrl);
            persisted =
              verifyResult.ok &&
              verifyResult.value !== null &&
              isTagMarkerAtLeast(parseTagMarker(verifyResult.value), marker, now);
          }
          if (!persisted) {
            anyWriteFailed = true;
          }
        }
        return marker;
      })
    );

    let epochInvalidated = true;
    if (durations?.revocation === true || anyWriteFailed) {
      // A revocation must invalidate every warmed L1 entry in this PoP. The
      // separate fence marker protects against stale tag writes, while the
      // epoch prevents a warmed handler from serving an old body if that
      // marker is evicted from the Workers Cache API.
      epochInvalidated = Boolean(
        await this._registerBackground(this._invalidateL2Epoch())
      );
    }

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

    if (
      (durations?.revocation === true && !epochInvalidated) ||
      (anyWriteFailed && (durations?.revocation === true || !epochInvalidated))
    ) {
      const error = new Error(
        durations?.revocation === true
          ? "Failed to confirm cross-handler revocation fence: tag marker or L2 epoch persistence failed."
          : "Failed to confirm cross-handler L2 cache invalidation: tag marker writes and L2 epoch invalidation failed."
      );
      error.code = "CACHE_INVALIDATION_UNCONFIRMED";
      throw error;
    }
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

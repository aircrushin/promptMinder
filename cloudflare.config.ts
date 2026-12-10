import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "prompt-minder",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-11-09",
    compatibilityFlags: ["nodejs_compat"],
    observability: {
      enabled: true,
      headSamplingRate: 1,
      logs: {
        enabled: true,
        headSamplingRate: 1,
        invocationLogs: true,
        persist: true,
      },
      traces: {
        enabled: true,
        headSamplingRate: 0.01,
        persist: true,
      },
    },
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      // Required runtime Worker secrets. Values are set with `cf workers secrets` / the
      // dashboard, never committed. Optional fallback overrides (ADMIN_TOKEN_SECRET,
      // CLERK_API_URL, MODELS_DEV_CACHE_TTL_MS, OPENAI_COMPAT_API_KEY, OPENAI_COMPAT_URL)
      // are intentionally omitted here because `bindings.secret()` marks secrets required
      // on deploy; any remote secrets remain preserved via keep_bindings.
      // NEXT_PUBLIC_* client values are inlined at build time.
      ADMIN_EMAILS: bindings.secret(),
      CLERK_SECRET_KEY: bindings.secret(),
      DATABASE_URL: bindings.secret(),
      NEXT_PUBLIC_BASE_URL: bindings.secret(),
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: bindings.secret(),
      SUPABASE_ANON_KEY: bindings.secret(),
      SUPABASE_URL: bindings.secret(),
      ZHIPU_API_KEY: bindings.secret(),
      ZHIPUAI_API_KEY: bindings.secret(),
    },
  }),
});

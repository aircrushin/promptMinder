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
      // dashboard, never committed. Optional settings and feature-specific keys with
      // defaults or graceful fallbacks (ADMIN_EMAILS, ADMIN_TOKEN_SECRET, CLERK_API_URL,
      // MODELS_DEV_CACHE_TTL_MS, NEXT_PUBLIC_BASE_URL, OPENAI_COMPAT_API_KEY,
      // OPENAI_COMPAT_URL, SUPABASE_ANON_KEY, SUPABASE_URL, ZHIPU_API_KEY,
      // ZHIPUAI_API_KEY) are intentionally omitted here because `bindings.secret()`
      // blocks deploys when unset; existing remote secrets stay preserved via keepSecrets.
      CLERK_SECRET_KEY: bindings.secret(),
      DATABASE_URL: bindings.secret(),
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: bindings.secret(),
    },
  }),
});

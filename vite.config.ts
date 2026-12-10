import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import vinext from "vinext";
import { cloudflare } from "@cloudflare/vite-plugin";

// Read by next.config.js so `vite build` does not emit Next's Node standalone server.
process.env.VINEXT_CLOUDFLARE_BUILD = "1";

const sharpStub = fileURLToPath(new URL("./lib/sharp-worker-stub.js", import.meta.url));
const premiumSkillsWorker = fileURLToPath(
  new URL("./lib/premium-skills-worker.js", import.meta.url),
);
const zeroKvCacheAdapter = fileURLToPath(
  new URL("./lib/cloudflare-cache-adapter.js", import.meta.url),
);

export default defineConfig({
  plugins: [
    vinext({
      cache: {
        data: {
          adapter: zeroKvCacheAdapter,
          options: {
            appPrefix: "prompt-minder",
            cacheOrigin: "https://vinext-cache.prompt-minder.com",
            ttlSeconds: 60 * 60 * 24 * 7,
            maxMemoryCacheSize: 16 * 1024 * 1024,
          },
          capabilities: {
            buildIdentity: "response-header",
            warmup: "data-cache",
          },
        },
      },
    }),
    cloudflare({
      viteEnvironment: {
        name: "rsc",
        childEnvironments: ["ssr"],
      },
    }),
  ],
  resolve: {
    alias: [
      { find: "sharp", replacement: sharpStub },
      { find: "@/lib/premium-skills-server", replacement: premiumSkillsWorker },
      { find: "@/lib/premium-skills-server.js", replacement: premiumSkillsWorker },
    ],
  },
});

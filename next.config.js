import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const withBundleAnalyzer = require("@next/bundle-analyzer")({
  enabled: process.env.ANALYZE === "true",
});
const withPWA = require("next-pwa")({
  dest: "public",
  disable: process.env.NODE_ENV === "development",
  register: true,
  skipWaiting: true,
  sw: "service-worker.js",
  buildExcludes: [/middleware-manifest.json$/],
  runtimeCaching: [
    {
      urlPattern: ({ url }) => /^\/(?:mcp(?:\/|$)|oauth(?:\/|$)|(?:\.well-known\/)|api\/(?:prompts|workspace-skills|evaluations)(?:\/|$)|prompts(?:\/|$))/.test(url.pathname),
      handler: "NetworkOnly",
    },
    ...require("next-pwa/cache"),
  ],
});

const nextConfig = {
  webpack: (config, { isServer }) => {
    if (process.env.BUNDLE_ANALYZE) {
      const { BundleAnalyzerPlugin } = require("webpack-bundle-analyzer");
      config.plugins.push(
        new BundleAnalyzerPlugin({
          analyzerMode: "static",
          reportFilename: isServer
            ? "../analyze/server.html"
            : "./analyze/client.html",
          openAnalyzer: false,
        })
      );
    }

    return config;
  },

  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "api.dicebear.com",
      },
      {
        protocol: "https",
        hostname: "source.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "cdn.buymeacoffee.com",
      },
      {
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
      {
        protocol: "https",
        hostname: "cdn.buymeacoffee.com",
        pathname: "/buttons/**",
      },
      {
        protocol: "https",
        hostname: "static.mkanime.ai",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
    ],
    dangerouslyAllowSVG: true,
    contentDispositionType: "attachment",
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
    formats: ["image/webp", "image/avif"],
    minimumCacheTTL: 60 * 60 * 24 * 30,
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 3840],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    unoptimized: false,
  },

  experimental: {
    optimizePackageImports: [
      "lucide-react",
      "@radix-ui/react-icons",
      "framer-motion",
      "@radix-ui/react-dialog",
      "@radix-ui/react-dropdown-menu",
      "@radix-ui/react-tabs",
      "@radix-ui/react-tooltip",
      "@radix-ui/react-select",
      "@radix-ui/react-scroll-area",
    ],
  },

  outputFileTracingRoot: path.join(__dirname),
  compress: true,

  // Node/Vercel builds keep standalone tracing. The vinext Cloudflare build sets
  // VINEXT_CLOUDFLARE_BUILD so Workers output is not wrapped as a Node server.
  ...(process.env.VINEXT_CLOUDFLARE_BUILD === "1" ? {} : { output: "standalone" }),

  serverExternalPackages: [
    "mcp-handler",
    "@modelcontextprotocol/server",
    "@modelcontextprotocol/core",
    "@clerk/mcp-tools",
  ],

  turbopack: {
    rules: {
      "*.svg": {
        loaders: ["@svgr/webpack"],
        as: "*.js",
      },
    },
  },
};

export default withBundleAnalyzer(withPWA(nextConfig));

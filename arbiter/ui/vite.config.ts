import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const sdkSrc = resolve(here, "../sdk/src");
const txlineSrc = resolve(here, "../../txline-sdk/src");

/**
 * The Arbiter + TxLINE SDKs are authored in NodeNext style, so their relative
 * imports carry explicit `.js` extensions that actually point at `.ts` sources.
 * Vite/esbuild won't swap `.js` for `.ts` on its own — this resolver does, so we
 * can consume the SDK source directly (hot-reloadable, no separate build step).
 */
function tsSourceResolver(): Plugin {
  return {
    name: "arbiter-ts-source-resolver",
    enforce: "pre",
    resolveId(source, importer) {
      if (!importer) return null;
      if (!source.startsWith("./") && !source.startsWith("../")) return null;
      if (!source.endsWith(".js")) return null;
      const abs = resolve(dirname(importer), source);
      const ts = abs.replace(/\.js$/, ".ts");
      if (existsSync(ts)) return ts;
      return null;
    },
  };
}

export default defineConfig({
  // GitHub Pages serves the app under /arbiter/; local dev + normal builds use /.
  base: process.env.GHPAGES ? "/arbiter/" : "/",
  plugins: [tsSourceResolver(), react()],
  resolve: {
    alias: {
      "@arbiter/sdk": resolve(sdkSrc, "index.ts"),
      "@superteam/txline-sdk": resolve(txlineSrc, "index.ts"),
    },
    // Keep a single copy of the on-chain singletons across the UI + both SDKs,
    // so `instanceof PublicKey`, BN identity, and the Anchor coder all agree.
    dedupe: ["@solana/web3.js", "@coral-xyz/anchor", "bn.js", "@solana/spl-token", "buffer"],
  },
  define: {
    // Some deps reference a bare `global`; map it to the browser global object.
    global: "globalThis",
  },
  optimizeDeps: {
    include: ["buffer", "bn.js", "@coral-xyz/anchor", "@solana/web3.js", "@solana/spl-token"],
    esbuildOptions: { target: "es2022" },
  },
  server: {
    port: 5173,
    fs: { allow: [here, sdkSrc, txlineSrc, resolve(here, "../..")] },
  },
});

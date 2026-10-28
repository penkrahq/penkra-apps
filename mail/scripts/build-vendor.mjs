// Bundles vendor-src/mail-runtime.mjs into the committed vendor/mail-runtime.mjs.
// Run: npm install && npm run build:vendor, then package from a clean directory
// without node_modules (the bundle is the shipped dependency).
import { build } from "esbuild";
import { mkdir } from "node:fs/promises";

await mkdir(new URL("../vendor/", import.meta.url), { recursive: true });

await build({
  entryPoints: [new URL("../vendor-src/mail-runtime.mjs", import.meta.url).pathname],
  outfile: new URL("../vendor/mail-runtime.mjs", import.meta.url).pathname,
  bundle: true,
  format: "esm",
  platform: "node",
  target: ["node20"],
  minify: true,
  legalComments: "eof",
  // The bundled libraries are CommonJS and call require() for Node built-ins
  // (e.g. require("tls")); an ESM bundle needs this shim.
  banner: {
    js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);",
  },
});

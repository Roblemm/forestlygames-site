import { registerHooks, stripTypeScriptTypes } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
// Tool protocol tests run on Node 24; only the unused Cloudflare entrypoint base is stubbed.
export const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "cloudflare:workers") return { url: "data:text/javascript,export class WorkerEntrypoint {}", shortCircuit: true };
  return nextResolve(specifier, context);
}, load(url, context, nextLoad) {
  // Wrangler bundles these shared TS files as ESM; mirror that across the root CJS package boundary.
  if (url.startsWith("file:") && url.includes("/src/lib/") && url.endsWith(".ts")) {
    return { format: "module", source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), "utf8")), shortCircuit: true };
  }
  return nextLoad(url, context);
} });

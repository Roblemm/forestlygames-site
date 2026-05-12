import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { config } from "dotenv";

/** Load `.env` then `.env.local` (override), so CLI tools match Next.js local env. */
export function loadEnvForCli(): void {
  const root = process.cwd();
  config({ path: resolve(root, ".env") });
  if (existsSync(resolve(root, ".env.local"))) {
    config({ path: resolve(root, ".env.local"), override: true });
  }
}

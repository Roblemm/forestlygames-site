import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { config as loadEnv } from "dotenv";
import { defineConfig } from "drizzle-kit";

// `import "dotenv/config"` only loads `.env`. Next.js / local dev use `.env.local` — load both so
// `npm run db:migrate` and `npm run db:push` see `DATABASE_URL` from `.env.local`.
const root = process.cwd();
loadEnv({ path: resolve(root, ".env") });
if (existsSync(resolve(root, ".env.local"))) {
  loadEnv({ path: resolve(root, ".env.local"), override: true });
}

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgresql://localhost:5432/forestly_budget",
  },
});

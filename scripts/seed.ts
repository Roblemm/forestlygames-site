/**
 * Seed studios and optional demo rows. Run after migrations: `npm run db:migrate` then `npm run db:seed`
 */
import { loadEnvForCli } from "../src/server/env/load-env-for-cli";

loadEnvForCli();

import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";

import * as schema from "../src/db/schema";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL required");
  process.exit(1);
}

const db = drizzle(neon(url), { schema });

async function main() {
  const existing = await db.select().from(schema.studios).limit(1);
  if (existing.length > 0) {
    console.log("Studios already exist, skipping seed.");
    return;
  }

  await db
    .insert(schema.studios)
    .values({
      slug: "forestlygames",
      name: "ForestlyGames",
      budgetPolicy: "flexible",
      currency: "USD",
    })
    .returning();

  const [gmg] = await db
    .insert(schema.studios)
    .values({
      slug: "gmg",
      name: "Moonlit Studio",
      budgetPolicy: "hard_cap",
      // USD dollars (not cents). Dashboard CSV row 4 labels the cap but does not export a number there;
      // set your real cap in /admin or update after seed. Default matches intended $5k PartnerStudio cap.
      overallCapAmount: "10000.00",
      currency: "USD",
    })
    .returning();

  const [coffee] = await db.insert(schema.fundingSources).values({ name: "Maple Demo Fund" }).returning();

  const [p1] = await db
    .insert(schema.projects)
    .values({
      owningStudioId: gmg.id,
      fundingSourceId: coffee.id,
      name: "Moonlight Rally",
      status: "Active",
      projectBudgetAmount: "500.00",
      countsAgainstStudioCap: true,
      budgetRule: "normal",
      studioCapReserve: "500.00",
    })
    .returning();

  await db.insert(schema.commitments).values({
    projectId: p1.id,
    personLabel: "Avery Demo",
    amount: "200.00",
    dueDate: "2026-05-04",
    status: "APPROVED",
    publicCode: "C001",
    agreementNeedsReview: true,
  });

  await db.insert(schema.resourceLines).values([
    {
      ownerLabel: "Normal",
      resourceType: "Robux",
      amountNative: "1000",
      usdEquivalent: "100.00",
      sortOrder: 0,
    },
    {
      ownerLabel: "",
      resourceType: "Maple Demo Fund",
      amountNative: null,
      usdEquivalent: "1000.00",
      sortOrder: 1,
    },
  ]);

  console.log("Seeded studios: forestlygames,", gmg?.slug, "and demo project", p1?.name);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

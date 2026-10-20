import { getDb, type Db } from "@/db";
import { budgetSettings, fundingSources, ledgerAccounts, projects, resourceLines, studios } from "@/db/schema";

export async function getStudios() {
  const db = getDb();
  return db.select().from(studios).orderBy(studios.slug);
}

export async function getProjectsForFilter() {
  const db = getDb();
  return db.select({ id: projects.id, name: projects.name }).from(projects).orderBy(projects.name);
}

export async function getResourceLines() {
  const db = getDb();
  return db.select().from(resourceLines).orderBy(resourceLines.sortOrder, resourceLines.ownerLabel);
}

export async function getLedgerAccounts() {
  const db = getDb();
  return db.select().from(ledgerAccounts).orderBy(ledgerAccounts.sortOrder, ledgerAccounts.accountName);
}

export async function getBudgetSettingsMap(db: Db = getDb()): Promise<Record<string, string>> {
  const rows = await db.select({ key: budgetSettings.key, value: budgetSettings.value }).from(budgetSettings);
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

export async function getFundingSources() {
  const db = getDb();
  return db.select().from(fundingSources).orderBy(fundingSources.name);
}

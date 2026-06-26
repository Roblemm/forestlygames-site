import { and, eq, gte, inArray, sql } from "drizzle-orm";

import { getDb } from "../../db";
import {
  agreementThreads,
  commitments,
  developerProjectMemberships,
  discordMessageActivityDaily,
  opsRiskEvents,
  projectDiscordLinks,
  projects,
} from "../../db/schema";

type DetectorResult = {
  created: number;
  updated: number;
  skipped: number;
};

type RiskUpsert = {
  stableKey: string;
  riskType: string;
  severity: string;
  discordUserId: string;
  projectId: string;
  evidence: Record<string, unknown>;
};

function daysAgoDate(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

async function upsertRiskEvents(rows: RiskUpsert[]): Promise<DetectorResult> {
  if (rows.length === 0) {
    return { created: 0, updated: 0, skipped: 0 };
  }

  const db = getDb();
  let created = 0;
  let updated = 0;

  for (const row of rows) {
    const [existing] = await db
      .select({ id: opsRiskEvents.id })
      .from(opsRiskEvents)
      .where(eq(opsRiskEvents.stableKey, row.stableKey))
      .limit(1);

    if (existing) {
      await db
        .update(opsRiskEvents)
        .set({
          lastSeenAt: new Date(),
          evidence: row.evidence,
          updatedAt: new Date(),
        })
        .where(eq(opsRiskEvents.id, existing.id));
      updated += 1;
      continue;
    }

    await db.insert(opsRiskEvents).values({
      stableKey: row.stableKey,
      riskType: row.riskType,
      severity: row.severity,
      discordUserId: row.discordUserId,
      projectId: row.projectId,
      evidence: row.evidence,
      status: "open",
    });
    created += 1;
  }

  return { created, updated, skipped: 0 };
}

export async function runBasicOpsRiskDetectors(options?: { activityLookbackDays?: number }): Promise<DetectorResult> {
  const db = getDb();
  const lookbackDays = options?.activityLookbackDays ?? 14;

  const links = await db
    .select({
      projectId: projectDiscordLinks.projectId,
      accessRoleId: projectDiscordLinks.accessRoleId,
      projectName: projects.name,
    })
    .from(projectDiscordLinks)
    .innerJoin(projects, eq(projectDiscordLinks.projectId, projects.id));

  if (links.length === 0) {
    return { created: 0, updated: 0, skipped: 1 };
  }

  const projectIds = [...new Set(links.map((link) => link.projectId))];
  const [memberships, agreementRows, commitmentRows, activityRows] = await Promise.all([
    db
      .select({
        discordUserId: developerProjectMemberships.discordUserId,
        projectId: developerProjectMemberships.projectId,
        roleId: developerProjectMemberships.roleId,
        detectedSource: developerProjectMemberships.detectedSource,
      })
      .from(developerProjectMemberships)
      .where(
        and(
          inArray(developerProjectMemberships.projectId, projectIds),
          eq(developerProjectMemberships.isActive, true),
        ),
      ),
    db
      .select({
        discordUserId: agreementThreads.discordUserId,
        projectId: agreementThreads.projectId,
      })
      .from(agreementThreads)
      .where(and(inArray(agreementThreads.projectId, projectIds), sql`${agreementThreads.discordUserId} is not null`)),
    db
      .select({
        projectId: commitments.projectId,
        personLabel: commitments.personLabel,
      })
      .from(commitments)
      .where(inArray(commitments.projectId, projectIds)),
    db
      .select({
        discordUserId: discordMessageActivityDaily.discordUserId,
        projectId: discordMessageActivityDaily.projectId,
        messageCount: sql<number>`coalesce(sum(${discordMessageActivityDaily.messageCount}), 0)::int`,
      })
      .from(discordMessageActivityDaily)
      .where(
        and(
          inArray(discordMessageActivityDaily.projectId, projectIds),
          gte(discordMessageActivityDaily.day, daysAgoDate(lookbackDays)),
          sql`${discordMessageActivityDaily.projectId} is not null`,
        ),
      )
      .groupBy(discordMessageActivityDaily.discordUserId, discordMessageActivityDaily.projectId),
  ]);

  const agreementKeys = new Set(
    agreementRows
      .filter((row) => row.discordUserId && row.projectId)
      .map((row) => `${row.discordUserId}:${row.projectId}`),
  );
  const commitmentProjectIds = new Set(commitmentRows.map((row) => row.projectId));
  const projectNameById = new Map(links.map((link) => [link.projectId, link.projectName]));
  const risks: RiskUpsert[] = [];

  for (const membership of memberships) {
    const key = `${membership.discordUserId}:${membership.projectId}`;
    if (agreementKeys.has(key) || commitmentProjectIds.has(membership.projectId)) {
      continue;
    }

    risks.push({
      stableKey: `missing-agreement:${key}`,
      riskType: "missing_agreement",
      severity: "high",
      discordUserId: membership.discordUserId,
      projectId: membership.projectId,
      evidence: {
        projectName: projectNameById.get(membership.projectId) ?? "Unknown project",
        roleId: membership.roleId,
        detectedSource: membership.detectedSource,
        reason: "Developer has mapped project membership but no agreement thread or project commitment was found.",
      },
    });
  }

  for (const activity of activityRows) {
    if (!activity.projectId || Number(activity.messageCount) < 3) continue;
    const key = `${activity.discordUserId}:${activity.projectId}`;
    if (agreementKeys.has(key) || commitmentProjectIds.has(activity.projectId)) continue;

    risks.push({
      stableKey: `work-before-contract:${key}`,
      riskType: "work_before_contract",
      severity: "high",
      discordUserId: activity.discordUserId,
      projectId: activity.projectId,
      evidence: {
        projectName: projectNameById.get(activity.projectId) ?? "Unknown project",
        messageCount: Number(activity.messageCount),
        lookbackDays,
        reason: "Developer activity was detected in a mapped project channel without an agreement thread or project commitment.",
      },
    });
  }

  return upsertRiskEvents(risks);
}

export async function hasAnyProjectDiscordLinks(): Promise<boolean> {
  const db = getDb();
  const [row] = await db.select({ id: projectDiscordLinks.id }).from(projectDiscordLinks).limit(1);
  return Boolean(row);
}

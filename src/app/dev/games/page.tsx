import { notFound } from "next/navigation";
import { AdminShellFrame } from "@/components/admin/AdminShellFrame";
import { AdminNavLink } from "@/components/admin/AdminNavLink";
import { GameProjectCard } from "@/components/admin/GameProjectCard";
import { NAV_ITEMS } from "@/lib/ops/ui-copy";

export default function GamesPreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <AdminShellFrame navigation={NAV_ITEMS.map(item => <AdminNavLink key={item.href} {...item} activeOverride={item.href === "/admin/projects"}>{item.label}</AdminNavLink>)} account="Sample preview">
    <p className="mb-2 text-xs text-zinc-400">Local preview · sample data</p>
    <h2 className="mb-5 text-2xl font-semibold">Games</h2>
    <div className="space-y-2">
      {["Sample game", "Sample game with a longer title", "Sample over-budget game"].map((name, i) => <GameProjectCard key={name} project={{id:`sample-${i}`, name, status:"Active", createdAt:"2026-07-12", studioSlug:"gmg", studioName:"Moonlit Studio", targetDeadline:"2026-07-17", projectLead:"Sample lead", projectBudgetAmount:"500", livePaidUsd:i === 2 ? 540 : 180, liveOpenObligationsUsd:i === 2 ? 0 : 320, livePlannedUsd:0, archivedAt:null}} />)}
    </div>
  </AdminShellFrame>;
}

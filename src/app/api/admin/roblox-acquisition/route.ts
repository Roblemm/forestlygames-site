import { NextRequest, NextResponse } from "next/server";

import { getCachedAcquisitionSnapshot } from "@/lib/roblox/acquisition";
import { canAccessOwnerArea, getAdminPermissionContextOrNull } from "@/lib/admin/permissions";

export const dynamic = "force-dynamic";

const MAX_UNIVERSES = 12;
const UNIVERSE_ID = /^\d{4,20}$/;

function isIsoDay(value: string | null): value is string {
  return value != null && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

export async function GET(request: NextRequest) {
  const context = await getAdminPermissionContextOrNull();
  if (!context || !canAccessOwnerArea(context)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const search = request.nextUrl.searchParams;
  const universeIds = [...new Set((search.get("universes") ?? "").split(",").map((value) => value.trim()).filter((value) => UNIVERSE_ID.test(value)))].slice(0, MAX_UNIVERSES);
  const start = search.get("start");
  const end = search.get("end");
  if (!universeIds.length || !isIsoDay(start) || !isIsoDay(end) || start >= end) {
    return NextResponse.json({ error: "Provide valid universe IDs and an inclusive date range." }, { status: 400 });
  }

  try {
    const snapshots = [];
    for (let index = 0; index < universeIds.length; index += 1) {
      snapshots.push(await getCachedAcquisitionSnapshot(universeIds[index], `${start}T00:00:00Z`, `${end}T00:00:00Z`));
      if (index < universeIds.length - 1) await new Promise((resolve) => setTimeout(resolve, 250));
    }
    return NextResponse.json({ snapshots, start, end });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not load Roblox analytics." }, { status: 502 });
  }
}

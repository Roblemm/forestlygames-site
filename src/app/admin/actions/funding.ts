"use server";

import { revalidatePath } from "next/cache";
import { activityActor, requireAuth } from "@/lib/admin/action-utils";
import { assertOwner } from "@/lib/admin/permissions";
import { revalidateAllAdminProjectData } from "@/lib/admin/cache";
import { runGmgFundingFormAction, saveGmgFunding, type FundingActionResult } from "@/lib/budget/funding";

export async function saveGmgFundingAction(form: FormData): Promise<FundingActionResult> {
  return runGmgFundingFormAction(form, {
    authorize: async () => { const context = await requireAuth(); assertOwner(context); return activityActor(context); },
    save: saveGmgFunding,
    invalidate: () => {
      revalidateAllAdminProjectData();
      for (const path of ["/admin", "/admin/settings", "/admin/projects", "/admin/reconciliation", "/admin/activity"]) revalidatePath(path);
    },
  });
}

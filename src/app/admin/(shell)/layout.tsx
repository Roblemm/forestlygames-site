import type { ReactNode } from "react";

import { stopViewAsAction } from "@/app/admin/actions/permissions";
import { AdminShellFrame } from "@/components/admin/AdminShellFrame";
import { AdminNavLink } from "@/components/admin/AdminNavLink";
import { SignOutButton } from "@/components/admin/SignOutButton";
import {FinanceIcon} from "@/components/admin/FinanceIcon";
import { canAccessOwnerArea, requireAdminPermissionContext } from "@/lib/admin/permissions";
import {
  NAV_ITEMS,
} from "@/lib/ops/ui-copy";

export default function AdminShellLayout({ children }: { children: ReactNode }) {
  const contextPromise = requireAdminPermissionContext();

  return (
    <AdminShellFrame
      navigation={<NavItems contextPromise={contextPromise} />}
      account={<Account contextPromise={contextPromise}/>}
      banner={<ImpersonationBanner contextPromise={contextPromise} />}
    >{children}</AdminShellFrame>
  );
}

async function NavItems({
  contextPromise,
}: {
  contextPromise: ReturnType<typeof requireAdminPermissionContext>;
}) {
  const context = await contextPromise;
  const navItems =
    context.accessibleProjectIds == null
      ? NAV_ITEMS
      : NAV_ITEMS.filter((item) => item.href === "/admin/projects");
  const items = canAccessOwnerArea(context)
    ? [...navItems, { href: "/admin/permissions", label: "Permissions", emoji: "🔐" }]
    : navItems;

  const primary=["/admin","/admin/projects","/admin/commitments","/admin/payments","/admin/funding","/admin/analytics"];
  const all=context.accessibleProjectIds==null?[...items,{href:"/admin/funding",label:"Funding",emoji:"Funding"}]:items;
  const link=(item:{href:string;label:string;emoji:string})=><AdminNavLink key={item.href} href={item.href} emoji={item.emoji}>{item.href==="/admin/commitments"?"Agreements":item.label}</AdminNavLink>;
  return <>{primary.flatMap(href=>all.filter(item=>item.href===href).map(link))}<details className="admin-more-tools"><summary><FinanceIcon name="more"/>More tools<FinanceIcon name="chevron"/></summary><div>{all.filter(item=>!primary.includes(item.href)&&item.href!=="/admin/settings").map(link)}</div></details><div className="admin-dark-settings">{all.filter(item=>item.href==="/admin/settings").map(link)}</div></>;
}

async function Account({contextPromise}:{contextPromise:ReturnType<typeof requireAdminPermissionContext>}){
 const context=await contextPromise;
 return <div className="admin-account"><div className="admin-profile"><span>{context.displayName.slice(0,1).toUpperCase()}</span><div><strong>{context.displayName}</strong><small>{context.role==="owner"?"Owner":context.role==="program_manager"?"Program manager":"Project manager"}</small></div></div><SignOutButton/></div>;
}

async function ImpersonationBanner({
  contextPromise,
}: {
  contextPromise: ReturnType<typeof requireAdminPermissionContext>;
}) {
  const context = await contextPromise;
  if (!context.isImpersonating) return null;

  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-amber-400/25 bg-amber-950/25 px-4 py-3.5 text-sm text-amber-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
      <p>
        Viewing this workspace as <span className="font-semibold">{context.displayName}</span>.
      </p>
      <form action={stopViewAsAction}>
        <button className="rounded-full border border-amber-400/40 bg-amber-950/50 px-3 py-1.5 text-sm font-medium text-amber-100 transition hover:bg-amber-900/45">
          Return to my view
        </button>
      </form>
    </div>
  );
}

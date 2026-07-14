import { redirect } from "next/navigation";

import { auth, isDiscordOAuthConfigured } from "@/auth";
import { SignInDiscordButton } from "@/components/admin/SignInDiscordButton";
import { SignOutButton } from "@/components/admin/SignOutButton";
import { getAdminPermissionContextOrNull } from "@/lib/admin/permissions";

export const metadata = {
  title: "Sign in",
};

export default async function AdminSignInPage() {
  const session = await auth();
  const adminContext = await getAdminPermissionContextOrNull();
  if (adminContext) {
    redirect("/admin");
  }

  const discordReady = isDiscordOAuthConfigured();

  return (
    <div className="w-full max-w-xl rounded-[32px] border border-white/10 bg-zinc-950/75 p-8 shadow-[0_28px_90px_rgba(0,0,0,0.35)] backdrop-blur-xl">
      <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-300/80">ForestlyGames Studio</p>
      <h1 className="mt-3 font-[family-name:var(--font-heading)] text-3xl font-semibold tracking-tight text-white">
        Sign in to the admin workspace
      </h1>
      <p className="mt-3 max-w-lg text-sm leading-6 text-zinc-400">
        Use the Discord account that already has owner or admin access. If your access was recently added, sign in again to refresh it.
      </p>

      {session?.user && !adminContext ? (
        <div className="mt-6 rounded-[24px] border border-amber-500/30 bg-amber-950/35 px-4 py-4 text-sm text-amber-100/95">
          <p className="font-medium text-amber-200">This Discord account is signed in, but it does not have admin access yet.</p>
          <p className="mt-2 text-amber-100/85">
            Switch to the correct account, or ask an owner to grant access from the permissions page.
          </p>
          <div className="mt-4">
            <SignOutButton />
          </div>
        </div>
      ) : null}

      {!discordReady ? (
        <div
          className="mt-6 rounded-[24px] border border-amber-500/30 bg-amber-950/35 px-4 py-4 text-sm text-amber-100/95"
          role="alert"
        >
          <p className="font-medium text-amber-200">Discord sign-in is not configured yet.</p>
          <p className="mt-2 text-amber-100/85">
            Add Discord OAuth credentials to the local environment, then restart the app so the sign-in button can connect.
          </p>
          <p className="mt-3 text-xs leading-5 text-amber-100/70">
            Expected keys: <code className="text-amber-100">DISCORD_CLIENT_ID</code> and{" "}
            <code className="text-amber-100">DISCORD_CLIENT_SECRET</code>.
          </p>
          <p className="mt-2 text-xs leading-5 text-amber-100/70">
            Redirect URL:{" "}
            <code className="break-all text-amber-100">http://localhost:3000/api/auth/callback/discord</code>
          </p>
        </div>
      ) : null}

      <SignInDiscordButton disabled={!discordReady || (!!session?.user && !adminContext)} />
    </div>
  );
}

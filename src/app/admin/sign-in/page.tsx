import { auth, isDiscordOAuthConfigured } from "@/auth";
import { SignInDiscordButton } from "@/components/admin/SignInDiscordButton";
import { SignOutButton } from "@/components/admin/SignOutButton";
import { getAdminPermissionContextOrNull } from "@/lib/admin/permissions";
import { redirect } from "next/navigation";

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
    <div className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8 shadow-2xl shadow-black/40">
      <h1 className="font-[family-name:var(--font-heading)] text-2xl font-semibold text-white">Admin sign-in</h1>
      <p className="mt-2 text-sm text-zinc-400">
        Discord account must either be owner-allowlisted in <code className="text-zinc-300">DISCORD_ADMIN_USER_IDS</code> or added on the permissions page.
      </p>

      {session?.user && !adminContext ? (
        <div className="mt-6 rounded-lg border border-amber-500/40 bg-amber-950/40 px-4 py-3 text-sm text-amber-100/95">
          <p className="font-medium text-amber-200">This Discord account does not have admin access</p>
          <p className="mt-2 text-amber-100/85">
            Sign out and continue with a different Discord account, or add this user on the permissions page from an owner account.
          </p>
          <div className="mt-4">
            <SignOutButton />
          </div>
        </div>
      ) : null}

      {!discordReady ? (
        <div
          className="mt-6 rounded-lg border border-amber-500/40 bg-amber-950/40 px-4 py-3 text-sm text-amber-100/95"
          role="alert"
        >
          <p className="font-medium text-amber-200">Discord OAuth is not configured</p>
          <p className="mt-2 text-amber-100/85">
            Add a non-empty <strong className="text-white">DISCORD_CLIENT_ID</strong> and{" "}
            <strong className="text-white">DISCORD_CLIENT_SECRET</strong> to{" "}
            <code className="rounded bg-black/30 px-1">.env.local</code>, then restart{" "}
            <code className="rounded bg-black/30 px-1">npm run dev</code>.
          </p>
          <p className="mt-2 text-xs text-amber-200/70">
            If your guide used different names, these aliases work too:{" "}
            <code className="text-amber-100">AUTH_DISCORD_ID</code> /{" "}
            <code className="text-amber-100">AUTH_DISCORD_SECRET</code>.
          </p>
          <p className="mt-2 text-xs text-amber-200/70">
            In the Discord Developer Portal → OAuth2, set redirect URL to{" "}
            <code className="break-all text-amber-100">
              http://localhost:3000/api/auth/callback/discord
            </code>{" "}
            (and your production URL when you deploy).
          </p>
        </div>
      ) : null}

      <SignInDiscordButton disabled={!discordReady || (!!session?.user && !adminContext)} />
    </div>
  );
}

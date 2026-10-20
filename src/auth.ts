import NextAuth from "next-auth";
import Discord from "next-auth/providers/discord";
import { getDb } from "@/db";
import { adminUsers } from "@/db/schema";
import { eq } from "drizzle-orm";

/** Auth.js reads `secret`; align with common env names (incl. mistaken `BETTER_AUTH_SECRET`). */
function resolveAuthSecret(): string {
  const fromEnv =
    process.env.AUTH_SECRET?.trim() ||
    process.env.NEXTAUTH_SECRET?.trim() ||
    process.env.BETTER_AUTH_SECRET?.trim();
  if (fromEnv) {
    return fromEnv;
  }
  if (process.env.NODE_ENV !== "production") {
    console.warn(
      "[auth] AUTH_SECRET (or NEXTAUTH_SECRET / BETTER_AUTH_SECRET) is unset — using a local dev fallback. Add AUTH_SECRET to .env.local for real sessions.",
    );
    return "local-dev-only-auth-secret-min-32-chars-do-not-use-in-prod";
  }
  throw new Error(
    "AUTH_SECRET is required in production. Set AUTH_SECRET (or NEXTAUTH_SECRET) in your host environment.",
  );
}

export function getDiscordAdminAllowlist(): Set<string> {
  return new Set(
    (process.env.DISCORD_ADMIN_USER_IDS ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

export function isDiscordAdminUser(userId: string): boolean {
  return getDiscordAdminAllowlist().has(userId);
}

async function isStoredAdminUser(userId: string): Promise<boolean> {
  const db = getDb();
  const [row] = await db
    .select({ discordUserId: adminUsers.discordUserId, isActive: adminUsers.isActive })
    .from(adminUsers)
    .where(eq(adminUsers.discordUserId, userId))
    .limit(1);
  return !!row?.isActive;
}

/** Supports both official names and common mis-copies from tutorials. */
export function getDiscordOAuthCredentials(): { clientId: string; clientSecret: string } {
  const clientId =
    process.env.DISCORD_CLIENT_ID?.trim() ||
    process.env.AUTH_DISCORD_ID?.trim() ||
    "";
  const clientSecret =
    process.env.DISCORD_CLIENT_SECRET?.trim() ||
    process.env.AUTH_DISCORD_SECRET?.trim() ||
    "";
  return { clientId, clientSecret };
}

export function isDiscordOAuthConfigured(): boolean {
  const { clientId, clientSecret } = getDiscordOAuthCredentials();
  return clientId.length > 0 && clientSecret.length > 0;
}

const discordOAuth = getDiscordOAuthCredentials();

export const { handlers, signIn, signOut, auth } = NextAuth({
  trustHost: true,
  secret: resolveAuthSecret(),
  pages: {
    signIn: "/admin/sign-in",
  },
  providers: [
    Discord({
      // Discord includes this issuer in OAuth callbacks (RFC 9207).
      issuer: "https://discord.com",
      clientId: discordOAuth.clientId,
      clientSecret: discordOAuth.clientSecret,
    }),
  ],
  callbacks: {
    async signIn({ profile }) {
      const allow = getDiscordAdminAllowlist();
      if (allow.size === 0 && !process.env.DATABASE_URL) {
        return false;
      }
      const discordId =
        profile && typeof profile === "object" && "id" in profile
          ? String((profile as { id: string }).id)
          : "";
      return discordId.length > 0 && (allow.has(discordId) || (await isStoredAdminUser(discordId)));
    },
    async jwt({ token, profile }) {
      if (profile && typeof profile === "object" && "id" in profile) {
        token.id = String((profile as { id: string }).id);
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user && typeof token.id === "string") {
        session.user.id = token.id;
      }
      return session;
    },
    authorized({ auth, request }) {
      const path = request.nextUrl.pathname;
      if (!path.startsWith("/admin")) {
        return true;
      }
      if (path === "/admin/sign-in" || path.startsWith("/admin/sign-in/")) {
        return true;
      }
      return !!auth?.user;
    },
  },
});

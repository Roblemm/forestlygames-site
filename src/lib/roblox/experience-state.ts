import { DEFAULT_ROBLOX_ACQUISITION_WATCHLIST } from "./acquisition-watchlist";

type PublicExperience = {
  id: number; rootPlaceId: number; name: string; description: string;
  creator: { id: number; name: string; type: string };
  playing: number; visits: number; created: string; updated: string;
  maxPlayers: number;
};

/** Official public API: no cookies, private dashboard endpoints, or additional credentials. */
export async function getExperienceState(universeId: string, fetcher = fetch) {
  const configured = DEFAULT_ROBLOX_ACQUISITION_WATCHLIST.find((game) => game.universeId === universeId);
  if (!configured) throw new Error("Universe is not in the configured Forestly watchlist.");
  const response = await fetcher(`https://games.roblox.com/v1/games?universeIds=${universeId}`, {
    signal: AbortSignal.timeout(8000), redirect: "manual",
  });
  if (!response.ok) throw new Error(`Roblox experience read failed (HTTP ${response.status}); retry later.`);
  const payload = await response.json() as { data?: PublicExperience[] };
  const game = payload.data?.find((entry) => String(entry.id) === universeId);
  if (!game) throw new Error("Roblox did not return public metadata for this universe.");
  return {
    universeId, configuredName: configured.name, name: game.name, rootPlaceId: String(game.rootPlaceId),
    description: game.description, creator: game.creator, currentPlayers: game.playing, visits: game.visits,
    createdAt: game.created, updatedAt: game.updated, maxPlayers: game.maxPlayers,
    source: "https://games.roblox.com/v1/games", observedAt: new Date().toISOString(),
    limitations: "Current public metadata only. Updated timestamp is not a verified publish version or QA approval. CCU is a snapshot, not peak CCU. Watchlist membership is not proof of ownership.",
  };
}

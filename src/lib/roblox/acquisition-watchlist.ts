export type RobloxAcquisitionWatchlistGame = { name: string; universeId: string };

/**
 * The default acquisition comparison watchlist. Browser-added entries remain
 * browser-local until we introduce a persisted project-to-universe mapping.
 */
export const DEFAULT_ROBLOX_ACQUISITION_WATCHLIST: readonly RobloxAcquisitionWatchlistGame[] = [
  { name: "Strikeout", universeId: "9560207033" },
  { name: "MAD SHOT", universeId: "10275046115" },
  { name: "My Brainrot House", universeId: "7937442146" },
  { name: "Mad ASMR Obby", universeId: "10163773457" },
  { name: "Merge a Mad Cat Army", universeId: "10382108608" },
  { name: "Checkout Wars", universeId: "9848348280" },
  { name: "+1 MAD PER SECOND", universeId: "10035960918" },
];

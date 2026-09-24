import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

async function main() {
  const { refreshActivePaymentInitiationMessages } = await import("../src/app/api/discord/interactions/handler");
  console.log(await refreshActivePaymentInitiationMessages());
}

void main();

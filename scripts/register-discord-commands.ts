import { registerDiscordCommands } from "../src/server/discord/register-commands";
import { loadEnvForCli } from "../src/server/env/load-env-for-cli";

loadEnvForCli();

registerDiscordCommands().catch((error) => {
  console.error(error);
  process.exit(1);
});

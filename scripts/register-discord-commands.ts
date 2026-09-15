import { registerDiscordCommands } from "../src/server/discord/register-commands";
import { loadEnvForCli } from "../src/server/env/load-env-for-cli";

loadEnvForCli();

registerDiscordCommands(process.argv.find(arg=>arg.startsWith("--guild="))?.slice(8)).catch((error) => {
  console.error(error);
  process.exit(1);
});

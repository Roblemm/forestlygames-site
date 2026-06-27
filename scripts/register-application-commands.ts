import { registerApplicationCommands } from "../src/server/discord/application-bot";
import { loadEnvForCli } from "../src/server/env/load-env-for-cli";

loadEnvForCli();

registerApplicationCommands().catch((error) => {
  console.error(error);
  process.exit(1);
});

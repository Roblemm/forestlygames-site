import { getApplicationBotEnv, joinApplicationThreads } from "../src/server/discord/application-bot";
import { loadEnvForCli } from "../src/server/env/load-env-for-cli";

loadEnvForCli();

async function main() {
  const env = getApplicationBotEnv();
  if (!env.token) throw new Error("Missing APPLICATION_BOT_TOKEN");

  const result = await joinApplicationThreads(env.threadsChannelId, { token: env.token });
  console.log(`Application threads scan complete. Scanned ${result.scanned}, joined ${result.joined}.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

import { getApplicationBotEnv, joinApplicationThreads } from "../src/server/discord/application-bot";
import { loadEnvForCli } from "../src/server/env/load-env-for-cli";

loadEnvForCli();

async function main() {
  const env = getApplicationBotEnv();
  if (!env.token) throw new Error("Missing APPLICATION_BOT_TOKEN");

  let lastLogAt = 0;
  const result = await joinApplicationThreads(env.threadsChannelId, {
    token: env.token,
    guildId: env.guildId,
    includeArchived: true,
    onProgress(progress) {
      if (progress.attempted === progress.scanned || progress.attempted - lastLogAt >= 25) {
        lastLogAt = progress.attempted;
        console.log(
          `Progress ${progress.attempted}/${progress.scanned}: joined ${progress.joined}, failed ${progress.failed}`,
        );
      }
    },
  });
  console.log(
    `Application threads scan complete. Scanned ${result.scanned}, joined ${result.joined}, failed ${result.failed}.`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

import {loadEnvForCli} from "../src/server/env/load-env-for-cli";
import {trubooBotToken,trubooServer} from "../src/lib/truboo-servers";
import {syncDiscordArchiveFromRest} from "../src/server/discord/hosted-archive";
loadEnvForCli();
async function main(){
 const guilds=(process.argv.find(a=>a.startsWith("--guilds="))?.slice(9)??"").split(",").filter(Boolean);
 const runs=Number(process.argv.find(a=>a.startsWith("--runs="))?.slice(7)??"1");
 const apply=process.argv.includes("--apply");
 if(!guilds.length||new Set(guilds).size!==guilds.length||!Number.isInteger(runs)||runs<1||runs>1000)throw new Error("Use --guilds=ID,ID [--runs=1..1000] [--apply]. Without --apply only checks access.");
 const token=trubooBotToken(process.env);
 for(const guild of guilds){
  const profile=trubooServer(process.env,guild);if(!profile)throw new Error("Target server has no Truboo profile.");
  const r=await fetch(`https://discord.com/api/v10/guilds/${guild}`,{headers:{authorization:`Bot ${token}`},redirect:"error",signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw new Error(`${profile.name}: Truboo access check returned HTTP ${r.status}. Invite Truboo and grant channel/history access first.`);
  const data=await r.json() as {id?:string};if(data.id!==guild)throw new Error("Server identity mismatch.");
  console.log(JSON.stringify({guildId:guild,name:profile.name,accessible:true,backfillDays:150,apply}));
 }
 if(!apply)return;
 // Explicit CLI targets are this run's archive approval. Never start the Teams operations worker here.
 process.env.DISCORD_ARCHIVE_GUILD_IDS=guilds.join(",");
 for(let run=0;run<runs;run++){
  for(const guild of guilds){
   const result=await syncDiscordArchiveFromRest(guild,{maxChannels:100,maxPagesPerChannel:5});
   console.log(JSON.stringify({run:run+1,...result}));
   if(result.failures.length)throw new Error("Sync paused after an error; progress is saved. Resolve access/rate/storage errors before restarting.");
   if(result.skipped){console.log("Another sync is active; leaving its lease intact.");return;}
  }
 }
 console.log("Requested passes finished; this does not imply all history is complete. Cursors are saved for the next run.");
}
main().catch(e=>{console.error(e instanceof Error?e.message:"Truboo sync failed");process.exitCode=1;});

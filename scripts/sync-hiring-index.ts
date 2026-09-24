import {loadEnvForCli} from "../src/server/env/load-env-for-cli";
import {discordReadClient,type LiveChannel} from "../src/server/discord/mcp-live";
import {storeDiscordArchiveChannels} from "../src/server/discord/hosted-archive";
import {HIRING_GUILD,APPLICATION_PARENT,CAREERS_PARENT} from "../src/lib/discord-workspace-contract";
loadEnvForCli();
async function main(){
 const read=discordReadClient(),parents=new Map([[APPLICATION_PARENT,"join-the-studio"],[CAREERS_PARENT,"careers"]]);
 const active=await read<{threads:LiveChannel[]}>(`/guilds/${HIRING_GUILD}/threads/active`);
 const targets=active.threads.filter(t=>parents.has(t.parent_id??""));await storeDiscordArchiveChannels(HIRING_GUILD,targets,parents);
 console.log(JSON.stringify({mode:"active",indexed:targets.length}));
 for(const parent of parents.keys())for(const mode of parent===APPLICATION_PARENT?["public","private"]:["public"]){
  let before:string|undefined,complete=false,total=0;
  for(let page=0;page<20;page++){
   const q=new URLSearchParams({limit:"100"});if(before)q.set("before",before);
   const result=await read<{threads:LiveChannel[];has_more:boolean}>(`/channels/${parent}/threads/archived/${mode}?${q}`);
   if(result.threads.some(t=>t.parent_id!==parent||t.guild_id&&t.guild_id!==HIRING_GUILD))throw new Error("Thread parent/server mismatch.");
   await storeDiscordArchiveChannels(HIRING_GUILD,result.threads,parents);total+=result.threads.length;
   if(!result.has_more){complete=true;break;}
   const next=result.threads.at(-1)?.thread_metadata?.archive_timestamp;if(!next||next===before)throw new Error("Archive cursor failed to advance.");before=next;
  }
  console.log(JSON.stringify({parentId:parent,mode,indexed:total,complete,nextBefore:complete?null:before}));
 }
 console.log("Metadata indexed; message-history backfill continues through the normal sync queue. No Discord messages or threads changed.");
}
main().catch(e=>{console.error(e instanceof Error&&!("query" in e)?e.message:"Hiring indexing failed; inspect database configuration.");process.exitCode=1;});

import {test} from "node:test";import assert from "node:assert/strict";
import {trubooServers,allowsTrubooTeamsCommands,trubooBotToken} from "./truboo-servers";
test("one Truboo identity, separate server profiles and fail-closed Teams controls",()=>{
 const env={DISCORD_GUILD_ID:"000000000000000000",DISCORD_BOT_TOKEN:"truboo",APPLICATION_BOT_TOKEN:"staff",APPLICATION_GUILD_ID:"1456519652279586992"};
 assert.equal(trubooBotToken(env),"truboo");assert.throws(()=>trubooBotToken({...env,DISCORD_BOT_TOKEN:undefined}));
 const profiles=trubooServers(env);assert.equal(profiles.length,3);
 assert.equal(allowsTrubooTeamsCommands(env,env.DISCORD_GUILD_ID),true);
 for(const guild of [undefined,"1456519652279586992","1404468879534723072","100000000000000001"])assert.equal(allowsTrubooTeamsCommands(env,guild),false);
 assert.equal(allowsTrubooTeamsCommands({...env,TRUBOO_SERVER_PROFILES_JSON:"[]"},env.DISCORD_GUILD_ID),false);
 assert.throws(()=>trubooServers({...env,TRUBOO_SERVER_PROFILES_JSON:JSON.stringify([{guildId:"1456519652279586992",name:"Hiring",purpose:"hiring",commandSet:"teams"}])}));
 assert.throws(()=>trubooServers({...env,TRUBOO_SERVER_PROFILES_JSON:"invalid"}));
 assert.throws(()=>trubooServers({...env,TRUBOO_SERVER_PROFILES_JSON:JSON.stringify([profiles[0],profiles[0]])}));
});

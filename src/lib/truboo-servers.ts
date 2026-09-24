import {z} from "zod/v4";
export type TrubooEnvironment={[key:string]:unknown;DISCORD_BOT_TOKEN?:string;DISCORD_GUILD_ID?:string;TRUBOO_SERVER_PROFILES_JSON?:string};
const server=z.object({guildId:z.string().regex(/^\d{17,20}$/),name:z.string().trim().min(1).max(100),purpose:z.enum(["teams","hiring","testing","other"]),commandSet:z.enum(["teams","none"]).default("none")}).strict();
export type TrubooServer=z.infer<typeof server>;
/** Profiles configure behavior; they do not grant archive access or Discord permissions. */
export function trubooServers(env:TrubooEnvironment):TrubooServer[]{
 const main=env.DISCORD_GUILD_ID?.trim();
 const defaults:TrubooServer[]=main?[server.parse({guildId:main,name:"Teams",purpose:"teams",commandSet:"teams"})]:[];
 if(env.TRUBOO_SERVER_PROFILES_JSON===undefined)return [...defaults,...(main==="850543329037123585"?[server.parse({guildId:"1456519652279586992",name:"Hiring",purpose:"hiring",commandSet:"none"}),server.parse({guildId:"1404468879534723072",name:"Testing",purpose:"testing",commandSet:"none"})]:[])];
 let parsed:unknown;try{parsed=JSON.parse(env.TRUBOO_SERVER_PROFILES_JSON);}catch{throw new Error("TRUBOO_SERVER_PROFILES_JSON must be a JSON array.");}
 const profiles=z.array(server).parse(parsed);
 if(new Set(profiles.map(p=>p.guildId)).size!==profiles.length)throw new Error("Duplicate Truboo server IDs.");
 if(profiles.some(p=>p.commandSet==="teams"&&p.guildId!==main))throw new Error("Teams commands can only be enabled in DISCORD_GUILD_ID.");
 return profiles;
}
export function trubooServer(env:TrubooEnvironment,guildId?:string){return trubooServers(env).find(p=>p.guildId===guildId);}
export function allowsTrubooTeamsCommands(env:TrubooEnvironment,guildId?:string):boolean{return !!guildId&&guildId===env.DISCORD_GUILD_ID?.trim()&&trubooServer(env,guildId)?.commandSet==="teams";}
/** Truboo keeps one identity everywhere. Never select the staff Applications bot by guild. */
export function trubooBotToken(env:TrubooEnvironment):string{
 const token=env.DISCORD_BOT_TOKEN?.trim();if(!token)throw new Error("Truboo bot credential DISCORD_BOT_TOKEN is not configured.");return token;
}

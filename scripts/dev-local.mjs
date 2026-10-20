import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

const require=createRequire(import.meta.url);
const root=fileURLToPath(new URL('../',import.meta.url));
require('dotenv').config({path:resolve(root,'.env.local'),quiet:true});
const configured=(...keys)=>keys.some(key=>process.env[key]?.trim());
const missing=[];
if(!configured('DATABASE_URL'))missing.push('DATABASE_URL');
if(!configured('AUTH_SECRET','NEXTAUTH_SECRET','BETTER_AUTH_SECRET'))missing.push('AUTH_SECRET');
if(!configured('DISCORD_CLIENT_ID','AUTH_DISCORD_ID'))missing.push('DISCORD_CLIENT_ID');
if(!configured('DISCORD_CLIENT_SECRET','AUTH_DISCORD_SECRET'))missing.push('DISCORD_CLIENT_SECRET');
if(missing.length){console.error('Local admin needs these keys in .env.local: '+missing.join(', '));process.exit(1);}

const origin='http://localhost:3000';
console.log(`Local admin: ${origin}/admin`);
console.log('Normal Discord sign-in. Uses DATABASE_URL from .env.local; saved edits affect that database.');
console.log(`Discord OAuth callback: ${origin}/api/auth/callback/discord`);
const child=spawn(process.execPath,[require.resolve('next/dist/bin/next'),'dev','--webpack','--hostname','127.0.0.1','--port','3000'],{
 cwd:root,stdio:'inherit',env:{...process.env,AUTH_URL:origin,NEXTAUTH_URL:origin},
});
child.on('error',error=>{console.error(error.message);process.exitCode=1;});
child.on('exit',code=>{process.exitCode=code??1;});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>child.kill(signal));

import assert from "node:assert/strict";
import {test,after} from "node:test";
import {PGlite} from "@electric-sql/pglite";
import {drizzle} from "drizzle-orm/pglite";
import {randomUUID} from "node:crypto";
import {requestRobloxApi,robloxApiUrl} from "./roblox-api";
const pg=new PGlite();after(()=>pg.close());
const db=drizzle(pg) as unknown as NonNullable<Parameters<typeof requestRobloxApi>[1]>["db"];
test("general Roblox API validates destinations/headers and handles reads, preview, multipart, replay and uncertain results",async()=>{
 await pg.exec("create table admin_activity_log(id uuid primary key,actor_label text,actor_user_id text,event_type text,summary text,target_type text,target_id text,metadata jsonb,after jsonb)");
 const base={method:"POST",path:"/cloud/v2/universes/123/test",reason:"Owner requested operation",requestId:randomUUID(),jsonBody:{value:42}};
 let calls=0,mode="ok";const deps={db,key:"secret-key",fetcher:(async(url,init)=>{
  calls++;assert.equal(new URL(String(url)).origin,"https://apis.roblox.com");assert.equal(new Headers(init?.headers).get("x-api-key"),"secret-key");assert.equal(init?.redirect,"manual");
  if(mode==="timeout")throw Error("secret-key");
  if(mode==="multipart"){assert.ok(init?.body instanceof FormData);assert.equal(init.body.get("request"),"{}");assert.equal((init.body.get("fileContent") as Blob).size,3);return new Response(null,{status:204});}
  if(mode==="redirect")return new Response(null,{status:302,headers:{location:"https://example.com/secret-key"}});
  if(mode==="rate")return Response.json({error:"rate"},{status:429,headers:{"retry-after":"5"}});
  if(mode==="large")return new Response("x".repeat(1100000),{headers:{"content-type":"text/plain"}});
  return Response.json({echo:"secret-key",operation:"operations/123"},{status:mode==="accepted"?202:200});
 }) as typeof fetch};
 const preview=await requestRobloxApi(base,deps);assert.ok("dryRun" in preview);assert.equal(preview.dryRun,true);assert.equal(calls,0);
 for(const path of ["https://evil.test/x","//evil.test/x","/x/../y","/x/%2e%2e/y","/x?y=1","/x%5cy","/x#fragment"]){await assert.rejects(requestRobloxApi({...base,path},deps));}assert.equal(calls,0);
 for(const h of ["x-api-key","Authorization","Host","Cookie","Content-Length","X-HTTP-Method-Override"]){await assert.rejects(requestRobloxApi({...base,headers:{[h]:"bad"}},deps),/cannot be overridden/);}
 assert.equal(robloxApiUrl("/cloud/v2/test",[{name:"id",value:"a b"},{name:"id",value:"c"}]).searchParams.getAll("id").length,2);
 await assert.rejects(requestRobloxApi({...base,method:"GET"},deps));
 const execute={...base,dryRun:false};let result=await requestRobloxApi(execute,deps);assert.equal(result.state,"complete");assert.ok(!JSON.stringify(result).includes("secret-key"));
 result=await requestRobloxApi(execute,deps);assert.equal(result.replayed,true);assert.equal(calls,1);
 await assert.rejects(requestRobloxApi({...execute,jsonBody:{value:43}},deps),/different operation/);
 mode="timeout";const uncertain={...execute,requestId:randomUUID()};await assert.rejects(requestRobloxApi(uncertain,deps),/uncertain/);const before=calls;assert.equal((await requestRobloxApi(uncertain,deps)).state,"uncertain");assert.equal(calls,before);
 mode="rate";result=await requestRobloxApi({...execute,requestId:randomUUID()},deps);assert.equal(result.state,"rejected");assert.equal((result.result as {retryAfter:string}).retryAfter,"5");
 mode="redirect";result=await requestRobloxApi({...execute,requestId:randomUUID()},deps);assert.equal(result.state,"uncertain");assert.ok(!JSON.stringify(result).includes("secret-key"));
 mode="accepted";assert.equal((await requestRobloxApi({...execute,requestId:randomUUID()},deps)).state,"accepted");
 mode="multipart";assert.equal((await requestRobloxApi({...execute,requestId:randomUUID(),jsonBody:undefined,multipart:{fields:{request:"{}"},files:[{field:"fileContent",filename:"test.bin",dataBase64:"YWJj"}]}},deps)).state,"complete");
 mode="large";result=await requestRobloxApi({method:"GET",path:"/cloud/v2/test",reason:"read",dryRun:false},deps);assert.equal((result.result as {truncated:boolean}).truncated,true);assert.equal((result.result as {responseBytes:number}).responseBytes,1048576);
});

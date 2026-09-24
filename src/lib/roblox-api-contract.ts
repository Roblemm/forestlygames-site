import {z} from "zod/v4";
const field=z.string().min(1).max(100).regex(/^[a-zA-Z0-9_.-]+$/);
const file=z.object({field,filename:z.string().min(1).max(200).refine(v=>!/[\r\n\x00]/.test(v)),contentType:z.string().max(150).default("application/octet-stream"),dataBase64:z.string().max(4194304).regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/)}).strict();
export const robloxApiInput=z.object({
 method:z.enum(["GET","HEAD","OPTIONS","POST","PUT","PATCH","DELETE"]),
 path:z.string().min(2).max(4000).describe("Absolute API path on https://apis.roblox.com, e.g. /cloud/v2/universes/123. No host or query string; use query."),
 query:z.array(z.object({name:z.string().min(1).max(200),value:z.string().max(8000)}).strict()).max(100).default([]),
 headers:z.record(z.string(),z.string().max(8000)).default({}).describe("Optional API-specific headers. Authentication and transport headers are controlled by the server."),
 jsonBody:z.json().optional(),rawBodyBase64:file.shape.dataBase64.optional(),
 multipart:z.object({fields:z.record(field,z.string().max(100000)).default({}),files:z.array(file).max(10).default([])}).strict().optional(),
 requestId:z.uuid().optional(),reason:z.string().trim().min(1).max(500),dryRun:z.boolean().default(true),
}).strict().superRefine((a,c)=>{
 const bodies=[a.jsonBody!==undefined,a.rawBodyBase64!==undefined,a.multipart!==undefined].filter(Boolean).length;
 if(bodies>1)c.addIssue({code:"custom",message:"Choose only one body: jsonBody, rawBodyBase64 or multipart."});
 if(["GET","HEAD"].includes(a.method)&&bodies)c.addIssue({code:"custom",message:"GET/HEAD cannot have a body."});
 if(!["GET","HEAD","OPTIONS"].includes(a.method)&&!a.requestId)c.addIssue({code:"custom",message:"Non-read methods require requestId for durable no-repeat execution."});
});

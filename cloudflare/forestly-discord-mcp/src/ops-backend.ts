/** Keep backend failures in MCP tool results, with bounded retries only for non-mutating previews. */
export async function callOpsBackend(operation:string,input:unknown,secret:string) {
 const preview=["discord_edit_message","discord_delete_message"].includes(operation) && (input as {dryRun?:boolean}|null)?.dryRun !== false;
 const requestId=(input as {requestId?:string}|null)?.requestId;
 const failure=(error:string,status?:number)=>({isError:true,content:[{type:"text" as const,text:JSON.stringify({error,operation,requestId,...(status?{upstreamStatus:status}:{}),instruction:preview?"Preview failed; no edit or deletion was attempted. Inspect the error before retrying the preview.":"Do not blindly retry a write. Inspect forestly_get_action_status using the original requestId for uncertain outcomes."})}]});
 for(let attempt=0;attempt<(preview?2:1);attempt++) {
  let response:Response;
  try {
   response=await fetch("https://www.forestlygames.com/api/mcp/ops",{method:"POST",headers:{authorization:`Bearer ${secret}`,"content-type":"application/json"},body:JSON.stringify({operation,input}),redirect:"manual",signal:AbortSignal.timeout(preview?15000:45000)});
  } catch {
   if(preview && attempt===0)continue;
   return failure("Forestly backend could not be reached or timed out.");
  }
  if(response.status>=300&&response.status<400)return failure("Operations backend redirected; request refused to protect credentials.",response.status);
  if(preview&&attempt===0&&[502,503,504].includes(response.status)){await response.body?.cancel();continue;}
  let result:{data?:unknown;error?:string};
  try{result=await response.json() as typeof result;}catch{return failure("Forestly backend returned an invalid response.",response.status);}
  if(!result || typeof result!=="object")return failure("Forestly backend returned an invalid response.",response.status);
  if(!response.ok)return failure(typeof result.error==="string"?result.error:`Operations backend returned HTTP ${response.status}.`,response.status);
  return {content:[{type:"text" as const,text:JSON.stringify(result.data)}],structuredContent:{data:result.data}};
 }
 return failure("Forestly preview failed.");
}

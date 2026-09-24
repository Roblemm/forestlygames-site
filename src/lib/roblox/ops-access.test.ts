import assert from "node:assert/strict";
import { test } from "node:test";
import { getOpsAnalytics, getOpsGroup, pollOpsAnalytics } from "./ops-access";

test("Roblox reads reject unapproved resources, preserve points, and reject unsafe poll paths", async () => {
  const fetcher = globalThis.fetch, key = process.env.ROBLOX_ANALYTICS_API_KEY;
  process.env.ROBLOX_ANALYTICS_API_KEY = "test-key";
  let calls = 0;
  const args = { universeId: "9848348280", metric: "DailyActiveUsers", start: "2026-09-01", end: "2026-09-03" };
  try {
    globalThis.fetch = async () => { calls++; return Response.json({ done: true, response: { values: [{ dataPoints: [{ time: "2026-09-01", value: 2, status: "Projected" }] }] } }); };
    await assert.rejects(getOpsAnalytics({ ...args, universeId: "1234567" }));
    await assert.rejects(getOpsGroup({ groupId: "1234567" }, "roles"));
    await assert.rejects(getOpsAnalytics({ ...args, start: "2026-02-31" }));
    assert.equal(calls, 0);
    const result = await getOpsAnalytics(args);
    assert.deepEqual(result.result, { values: [{ dataPoints: [{ time: "2026-09-01", value: 2, status: "Projected" }] }] });
    globalThis.fetch = async () => Response.json({ done: false, path: "https://attacker.test/collect" });
    await assert.rejects(getOpsAnalytics(args), /unexpected operation path/);
    const path = `v1/universes/${args.universeId}/operations/metrics/pending-query`;
    globalThis.fetch = async () => Response.json({ done: false, path });
    const pending = await getOpsAnalytics(args);
    assert.equal(pending.status, "pending");
    await assert.rejects(pollOpsAnalytics({ universeId: args.universeId, operationPath: path.replace(args.universeId, "9560207033") }), /unexpected operation/);
    globalThis.fetch = async () => Response.json({ done: true, response: { values: [] } });
    assert.equal((await pollOpsAnalytics({ universeId: args.universeId, operationPath: path })).status, "complete");
    globalThis.fetch = async () => Response.json({ done: true, error: { code: 2000 } });
    await assert.rejects(getOpsAnalytics(args), /operation failed/);
    globalThis.fetch = async () => Response.json({ done: true });
    await assert.rejects(getOpsAnalytics(args), /not a zero/);
  } finally { globalThis.fetch = fetcher; if (key === undefined) delete process.env.ROBLOX_ANALYTICS_API_KEY; else process.env.ROBLOX_ANALYTICS_API_KEY = key; }
});

 test('analytics forwards source breakdowns, filters, granularity and dimension-value queries intact',async()=>{
 const old=globalThis.fetch,key=process.env.ROBLOX_ANALYTICS_API_KEY;process.env.ROBLOX_ANALYTICS_API_KEY='fixture';let calls=0;
 const base={universeId:'9848348280',metric:'UniqueUsersWithImpressions',start:'2026-09-01',end:'2026-09-02',granularity:'None',breakdown:['AcquisitionSource'],filter:[],limit:100};
 try{
 globalThis.fetch=async(url,init)=>{calls++;const body=JSON.parse(String(init?.body));assert.deepEqual(body.breakdown,['AcquisitionSource']);assert.equal(body.granularity,'None');assert.equal(body.limit,100);return Response.json({done:true,response:{values:[{breakdowns:[{dimension:'AcquisitionSource',value:'HomeRecommendation'}],dataPoints:[{value:42}]}]}});};
 const r=await getOpsAnalytics(base);assert.deepEqual((r.result as any).values[0].breakdowns,[{dimension:'AcquisitionSource',value:'HomeRecommendation'}]);
 await assert.rejects(getOpsAnalytics({...base,breakdown:['InventedDimension']}),/Dimension/);assert.equal(calls,1);
 globalThis.fetch=async(url,init)=>{assert.ok(String(url).endsWith('/dimension-values'));const b=JSON.parse(String(init?.body));assert.deepEqual(b.dimensions,['AcquisitionSource']);assert.deepEqual(b.filter,[{dimension:'AcquisitionSource',values:['HomeRecommendation'],operation:'In'}]);return Response.json({done:true,response:{dimensionValues:[{value:'HomeRecommendation'}]}});};
 await getOpsAnalytics({...base,breakdown:[],dimensions:['AcquisitionSource'],filter:[{dimension:'AcquisitionSource',values:['HomeRecommendation'],operation:'In'}]},true);
 }finally{globalThis.fetch=old;if(key===undefined)delete process.env.ROBLOX_ANALYTICS_API_KEY;else process.env.ROBLOX_ANALYTICS_API_KEY=key;}
 });

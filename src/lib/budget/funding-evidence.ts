/** Evidence stays separate from live balances. Amounts here are quoted historical rows. */
export function fundingEvidence(text:string){
 const sources=[...new Set(text.match(/https:\/\/[^\s<>]+/g)??[])].map(url=>url.replace(/[.,;)]+$/,''));
 const items:Array<{label:string;amount:number}>=[];
 for(const match of text.matchAll(/(?:^|[•\n])\s*([^•\n:]{1,100}):\s*\$([\d,]+(?:\.\d{1,2})?)/g))items.push({label:match[1].trim(),amount:Number(match[2].replaceAll(',',''))});
 if(!items.length)for(const match of text.matchAll(/^([+−-])\s*\$([\d,]+(?:\.\d{1,2})?)\s+(.+)$/gm))items.push({label:match[3].trim(),amount:Number(match[2].replaceAll(',',''))*(match[1]==='+'?1:-1)});
 const clean=text.replace(/https:\/\/[^\s<>]+/g,'').trim();
 const paragraphs=clean.split(/\n\s*\n|(?<=[.!?])\s+(?=[A-Z])/).map(s=>s.trim()).filter(Boolean);
 return {sources,items,paragraphs};
}

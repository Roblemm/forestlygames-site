import {cents} from "./money";

/** Display warning only. Does not pause spending or change any funding/expense. */
export function cashHealth(cash:number,available:number,unknown=false){
 const freePercent=cash>0?Math.max(0,Math.min(100,available/cash*100)):0;
 if(unknown)return {level:"unknown" as const,icon:"❔",label:"Cash needs confirmation",freePercent:null};
 if(cents(available)<0)return {level:"shortfall" as const,icon:"🔴",label:"Funding shortfall",freePercent:0};
 if(cents(available)===0)return {level:"tight" as const,icon:"⚠️",label:"No free cash",freePercent:0};
 if(freePercent<=10)return {level:"tight" as const,icon:"⚠️",label:"Low cash buffer",freePercent};
 return {level:"healthy" as const,icon:"🟢",label:"Cash available after plans",freePercent};
}

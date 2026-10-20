"use client";
import Image from "next/image";
import {useEffect,useRef,useState} from "react";

/** A small, optional hello. Never tied to payments or financial outcomes. */
export function FinanceTruboo(){
 const [greeted,setGreeted]=useState(false),[wave,setWave]=useState(0);
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);},[]);
 function sayHi(){
  if(timer.current)clearTimeout(timer.current);
  setGreeted(true);setWave(value=>value+1);
  timer.current=setTimeout(()=>setGreeted(false),3200);
 }
 return <div className="finance-truboo"><span className="finance-truboo-greeting" role="status" aria-live="polite">{greeted?"Hihi! Stay Mad 💛":""}</span><button type="button" className="finance-truboo-button" aria-label="Say hi to Truboo" onClick={sayHi}><span key={wave} className={`finance-truboo-figure${wave?" is-waving":""}`}><Image src="/brand/mascot-smile.png" width={180} height={180} sizes="180px" alt=""/></span><span className="finance-truboo-spark spark-one" aria-hidden="true"/><span className="finance-truboo-spark spark-two" aria-hidden="true"/><span className="finance-truboo-invite" aria-hidden="true">Say hi! <span>↗</span></span></button><span className="finance-truboo-shadow" aria-hidden="true"/></div>;
}

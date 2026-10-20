"use client";
import {useEffect,useId,useRef,type ReactNode} from "react";
import {AdminModalPortal} from "./AdminModalPortal";
import {FinanceIcon} from "./FinanceIcon";

export function FinanceDialog({title,onClose,children,pending=false,dark=false}:{title:string;onClose:()=>void;children:ReactNode;pending?:boolean;dark?:boolean}) {
  const titleId=useId(),root=useRef<HTMLDivElement>(null),panel=useRef<HTMLDivElement>(null),close=useRef(onClose),busy=useRef(pending);
  useEffect(()=>{close.current=onClose;busy.current=pending;},[onClose,pending]);
  useEffect(()=>{
    const previous=document.activeElement as HTMLElement|null,overflow=document.body.style.overflow;
    const siblings=Array.from(document.body.children).filter(el=>!root.current||!el.contains(root.current)) as HTMLElement[];
    const prior=siblings.map(el=>el.inert);siblings.forEach(el=>{el.inert=true;});document.body.style.overflow="hidden";
    const focusable=()=>Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([type="hidden"]):not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex="0"]')??[]).filter(el=>el.getClientRects().length>0);
    (panel.current?.querySelector<HTMLElement>('[data-autofocus]')??panel.current)?.focus();
    function key(event:KeyboardEvent){
      if(event.key==="Escape"){event.preventDefault();if(!busy.current)close.current();}
      if(event.key==="Tab"){
        const items=focusable(),first=items[0],last=items.at(-1);
        if(!first){event.preventDefault();panel.current?.focus();return;}
        if(event.shiftKey&&(document.activeElement===first||document.activeElement===panel.current||!panel.current?.contains(document.activeElement))){event.preventDefault();last?.focus();}
        else if(!event.shiftKey&&(document.activeElement===last||document.activeElement===panel.current||!panel.current?.contains(document.activeElement))){event.preventDefault();first.focus();}
      }
    }
    document.addEventListener("keydown",key);
    return()=>{document.removeEventListener("keydown",key);siblings.forEach((el,index)=>{el.inert=prior[index];});document.body.style.overflow=overflow;if(previous?.isConnected)previous.focus();};
  },[]);
  return <AdminModalPortal><div ref={root} className="finance-overlay"><div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} className={`finance-dialog${dark?" finance-dialog-dark":""}`}><div className="finance-dialog-heading"><h2 id={titleId}>{title}</h2><button type="button" className="finance-icon-button" disabled={pending} onClick={onClose} aria-label="Close dialog"><FinanceIcon name="close"/></button></div>{children}</div></div></AdminModalPortal>;
}

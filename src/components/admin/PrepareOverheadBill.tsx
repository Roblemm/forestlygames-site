"use client";
import {useState,useTransition} from 'react';
import {useRouter} from 'next/navigation';
import {prepareOverheadBillAction} from '@/app/admin/actions/overhead';
export function PrepareOverheadBill({scheduleId,dueOn}:{scheduleId:string;dueOn:string}){
 const [pending,start]=useTransition(),[error,setError]=useState(''),router=useRouter();
 return <><button type="button" disabled={pending} onClick={()=>start(async()=>{try{const row=await prepareOverheadBillAction(scheduleId,dueOn);router.push(`/admin/commitments?project=${row.projectId}&edit=${row.id}`);}catch(e){setError(e instanceof Error?e.message:'Unable to prepare bill.');}})}>{pending?'Preparing…':'Prepare bill'} ↗</button>{error&&<p role="alert">{error}</p>}</>;
}

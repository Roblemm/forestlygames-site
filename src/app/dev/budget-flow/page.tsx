import {notFound} from 'next/navigation';
import {FinanceWholeBudgetFlow} from '@/components/admin/FinanceWholeBudgetFlow';
import {AdminShellFrame} from '@/components/admin/AdminShellFrame';
import {OpsPageHeader} from '@/components/admin/ops-ui/OpsPageHeader';
export default function BudgetFlowPreview(){
 if(process.env.NODE_ENV!=='development')notFound();
 return <AdminShellFrame navigation={null} account={<span>Design preview</span>}><OpsPageHeader title="Whole budget"/><div style={{background:'#fffdf5',padding:28,borderRadius:22}}><FinanceWholeBudgetFlow funded={1000} breakdown={{paid:[{id:'p1',projectId:'cats',project:'Merge a Mad Cat Army',label:'Developer',amount:400.05,kind:'paid'},{id:'p2',projectId:'asmr',project:'What Makes You Mad ASMR Obby',label:'Developer',amount:125.12,kind:'paid'}],bills:[{id:'b1',projectId:'asmr',project:'What Makes You Mad ASMR Obby',label:'Scripting',amount:10.03,kind:'bill',status:'APPROVED'},{id:'s1',projectId:'overhead',project:'Overhead',label:'Next month',amount:200,kind:'forecast',status:'SCHEDULED'}],reserved:[{id:'r1',projectId:'asmr',project:'What Makes You Mad ASMR Obby',label:'Allocation',amount:50.09,kind:'allocation'}]}}/></div></AdminShellFrame>;
}

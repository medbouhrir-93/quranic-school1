"use client";
import { useCallback, useEffect, useState } from "react";
import { aqFetch } from "@/lib/ahl-alquran/client";
import { authFetch } from "@/lib/client-session";

type School = "otrojah" | "ahl-alquran";
type Entry = { id:number; amount:number; status:string; period?:string; dueDate?:string; receiptNo?:string; paidAt?:string|null };
type Data = { payroll: (Entry & {otrojahStaffId:number|null;aqTeacherId:number|null})[]; tuition:(Entry & {studentId:number})[] };
const labels = {
 fr:{title:"Finances",payroll:"Rémunération",tuition:"Scolarité",amount:"Montant",period:"Mois",due:"Échéance",receiptLabel:"Référence",status:"Statut",paid:"Payé",unpaid:"À payer",save:"Enregistrer",history:"Historique",empty:"Aucune opération",error:"Opération impossible",loading:"Chargement…",method:"Mode de paiement",notes:"Notes",date:"Date de paiement",total:"Total",received:"Payé",pending:"Restant",reference:"Référence du reçu",required:"Vérifiez les informations",paidStatus:"Payé",dueStatus:"À payer",settle:"Enregistrer le paiement",settling:"Validation…",settled:"Paiement enregistré",receipt:"Reçu",payslip:"Fiche de paie"},
 en:{title:"Finance",payroll:"Payroll",tuition:"Tuition",amount:"Amount",period:"Month",due:"Due date",receiptLabel:"Reference",status:"Status",paid:"Paid",unpaid:"Due",save:"Save",history:"History",empty:"No entries",error:"Operation failed",loading:"Loading…",method:"Payment method",notes:"Notes",date:"Payment date",total:"Total",received:"Paid",pending:"Outstanding",reference:"Receipt reference",required:"Check the details",paidStatus:"Paid",dueStatus:"Due",settle:"Mark as paid",settling:"Saving…",settled:"Payment recorded",receipt:"Receipt",payslip:"Payslip"},
 ar:{title:"المالية",payroll:"رواتب المعلمين",tuition:"الرسوم الدراسية",amount:"المبلغ",period:"الشهر",due:"تاريخ الاستحقاق",receiptLabel:"المرجع",status:"الحالة",paid:"مدفوع",unpaid:"مستحق",save:"حفظ",history:"السجل",empty:"لا توجد عمليات",error:"تعذرت العملية",loading:"جار التحميل…",method:"طريقة الدفع",notes:"ملاحظات",date:"تاريخ الدفع",total:"الإجمالي",received:"المدفوع",pending:"المتبقي",reference:"رقم الإيصال",required:"تحقق من البيانات",paidStatus:"مدفوع",dueStatus:"مستحق",settle:"تسجيل الدفع",settling:"جار الحفظ…",settled:"تم تسجيل الدفع",receipt:"إيصال",payslip:"قسيمة الراتب"}
};
const dateNow=()=>new Date().toISOString().slice(0,10);
export function PersonFinance({school,kind,personId,lang="fr"}:{school:School;kind:"payroll"|"tuition";personId:number;lang?:"fr"|"en"|"ar"}) {
 const w=labels[lang]; const [data,setData]=useState<Data|null>(null); const [error,setError]=useState("");const [busy,setBusy]=useState(false);
 const [settlingId,setSettlingId]=useState<number|null>(null);const [amount,setAmount]=useState("");const [period,setPeriod]=useState(dateNow().slice(0,7));const [dueDate,setDueDate]=useState(dateNow());const [receiptNo,setReceiptNo]=useState("");const [status,setStatus]=useState("due");
 const request=useCallback((url:string,init?:RequestInit)=>school==="ahl-alquran"?aqFetch(url,init):authFetch(url,init),[school]);
 useEffect(()=>{let cancelled=false;request(`/api/admin/finance?school=${school}`).then(async r=>{if(!r.ok)throw Error(String(r.status));return r.json()}).then(d=>{if(!cancelled)setData(d)}).catch(()=>{if(!cancelled)setError(w.error)});return()=>{cancelled=true}},[request,school,w.error]);
 const rows:Entry[] = kind==="tuition" ? (data?.tuition??[]).filter(x=>x.studentId===personId) : (data?.payroll??[]).filter(x=>(school==="otrojah"?x.otrojahStaffId:x.aqTeacherId)===personId);
 const total=rows.reduce((n,r)=>n+r.amount,0),paid=rows.filter(r=>r.status==="paid").reduce((n,r)=>n+r.amount,0);
 async function save(e:React.FormEvent){e.preventDefault();setError("");const cents=Math.round(Number(amount)*100);if(!Number.isSafeInteger(cents)||cents<=0||!personId){setError(w.required);return}setBusy(true);
 const isPaid=status==="paid";const body=kind==="tuition"?{kind,studentId:personId,amount:cents,dueDate,receiptNo,status:isPaid?"paid":"pending",paidAt:isPaid?dateNow():undefined}:{kind,teacherId:personId,amount:cents,period,status:isPaid?"paid":"due",paidAt:isPaid?dateNow():undefined};
 try{const r=await request(`/api/admin/finance?school=${school}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});if(!r.ok)throw Error((await r.json().catch(()=>({}))).error||w.error);const fresh=await request(`/api/admin/finance?school=${school}`);if(!fresh.ok)throw Error(w.error);setData(await fresh.json());setAmount("");setReceiptNo("");}catch(e){setError(e instanceof Error?e.message:w.error)}finally{setBusy(false)} }
 async function settle(id:number){
  if(busy||settlingId!==null)return;
  setSettlingId(id);setError("");
  try{
   const response=await request(`/api/admin/finance?school=${school}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind,id,paidAt:dateNow()})});
   if(!response.ok)throw Error((await response.json().catch(()=>({}))).error||w.error);
   const refreshed=await request(`/api/admin/finance?school=${school}`);
   if(!refreshed.ok)throw Error(w.error);
   setData(await refreshed.json());
  }catch(e){setError(e instanceof Error?e.message:w.error)}finally{setSettlingId(null)}
 }
 function downloadReceipt(row: Entry) {
  if (kind !== "tuition" || row.status !== "paid") return;
  const lines = [
   ["School", school], ["Receipt reference", row.receiptNo ?? `PAY-${row.id}`],
   ["Student ID", String(personId)], ["Amount (minor units)", String(row.amount)],
   ["Paid on", row.paidAt ?? ""], ["Due date", row.dueDate ?? ""]
  ];
  const csv = lines.map(fields => fields.map(field => `"${field.replaceAll('"', '""')}"`).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = `receipt-${school}-${row.id}.csv`; anchor.click();
  URL.revokeObjectURL(url);
 }
 function downloadPayslip(row: Entry) {
  if (kind !== "payroll" || row.status !== "paid") return;
  const lines = [
   ["School", school], ["Payroll record", String(row.id)],
   ["Teacher ID", String(personId)], ["Period", row.period ?? ""],
   ["Amount (minor units)", String(row.amount)], ["Paid on", row.paidAt ?? ""]
  ];
  // CSV values are escaped and formula-prefixed cells are neutralized.
  const cell = (value: string) => {
   const safe = /^\s*[=+@-]/.test(value) ? "'" + value : value;
   return `"${safe.replaceAll('"', '""')}"`;
  };
  const csv = lines.map(fields => fields.map(cell).join(",")).join("\r\n") + "\r\n";
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = `payslip-${school}-${row.id}.csv`; anchor.click();
  URL.revokeObjectURL(url);
 }
 const fmt=(n:number)=>(n/100).toLocaleString(lang==="ar"?"ar":lang==="en"?"en-CA":"fr-CA",{minimumFractionDigits:2,maximumFractionDigits:2});
 return <section className="mt-5 rounded-2xl border border-[#dfe5dd] bg-white p-4" dir={lang==="ar"?"rtl":"ltr"}><h3 className="mb-3 text-sm font-bold text-[#11352a]">{kind==="tuition"?w.tuition:w.payroll}</h3>
 <div className="mb-4 grid grid-cols-3 gap-2 text-center">{[[w.total,total],[w.received,paid],[w.pending,total-paid]].map(([label,value])=><div key={String(label)} className="rounded-xl bg-[#edf3e9] p-2"><div className="text-[10px]">{label}</div><strong className="text-sm">{fmt(Number(value))}</strong></div>)}</div>
 <form onSubmit={save} className="grid gap-2 sm:grid-cols-2"><label className="text-xs">{w.amount}<input required type="number" min="0.01" step="0.01" className="input mt-1 w-full" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
 {kind==="tuition"?<><label className="text-xs">{w.due}<input required type="date" className="input mt-1 w-full" value={dueDate} onChange={e=>setDueDate(e.target.value)}/></label><label className="text-xs">{w.reference}<input required minLength={4} maxLength={60} pattern="[A-Za-z0-9_-]{4,60}" className="input mt-1 w-full" value={receiptNo} onChange={e=>setReceiptNo(e.target.value)}/></label></>:<label className="text-xs">{w.period}<input required type="month" className="input mt-1 w-full" value={period} onChange={e=>setPeriod(e.target.value)}/></label>}
 <label className="text-xs">{w.status}<select className="input mt-1 w-full" value={status} onChange={e=>setStatus(e.target.value)}><option value="due">{w.dueStatus}</option><option value="paid">{w.paidStatus}</option></select></label><button disabled={busy} type="submit" className="self-end rounded-xl bg-[#11352a] px-4 py-3 text-xs font-semibold text-white disabled:opacity-50">{w.save}</button></form>
 {error&&<p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
 <h4 className="mb-2 mt-5 text-xs font-bold">{w.history}</h4>{!data&&!error?<p className="text-xs">{w.loading}</p>:rows.length===0?<p className="text-xs text-[#7c897e]">{w.empty}</p>:<div className="overflow-x-auto"><table className="w-full text-start text-xs"><thead><tr className="border-b"><th className="p-2 text-start">{w.amount}</th><th className="p-2 text-start">{kind==="tuition"?w.due:w.period}</th><th className="p-2 text-start">{w.status}</th><th className="p-2 text-start">{w.date}</th><th className="p-2 text-start">{w.save}</th></tr></thead><tbody>{rows.map(r=><tr key={r.id} className="border-b"><td className="p-2">{fmt(r.amount)}</td><td className="p-2">{r.dueDate||r.period}</td><td className="p-2">{r.status==="paid"?w.paidStatus:w.dueStatus}</td><td className="p-2">{r.paidAt||"—"}</td><td className="p-2">{r.status==="paid"&&kind==="payroll"&&<button type="button" onClick={()=>downloadPayslip(r)} className="rounded-lg border border-[#cbdccc] px-2 py-1 text-[#11352a]">{w.payslip}</button>}{r.status==="paid"&&kind==="tuition"&&<button type="button" onClick={()=>downloadReceipt(r)} className="rounded-lg border border-[#cbdccc] px-2 py-1 text-[#11352a]">{w.receipt}</button>}{r.status!=="paid"&&<button type="button" disabled={busy||settlingId!==null} onClick={()=>void settle(r.id)} className="rounded-lg border border-[#cbdccc] px-2 py-1 text-[#11352a] disabled:opacity-50">{settlingId===r.id?w.settling:w.settle}</button>}</td></tr>)}</tbody></table></div>}</section>
}

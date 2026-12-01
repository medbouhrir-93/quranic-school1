"use client";

import { useI18n } from "@/i18n/provider";

import { FormEvent, ReactNode, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, Check, ChevronRight, Inbox, LoaderCircle, Trash2, X } from "lucide-react";
import { cn, initials } from "@/lib/utils";
import { useSchool } from "@/components/school-context";
import type { SchoolData } from "@/lib/types";

export function Button({ children, variant = "primary", size = "md", loading, className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger" | "gold"; size?: "sm" | "md" | "icon"; loading?: boolean }) {
  return <button {...props} disabled={loading || props.disabled} className={cn("inline-flex shrink-0 items-center justify-center gap-2 rounded-xl font-semibold transition-all duration-200 disabled:opacity-50", size === "sm" ? "h-9 px-3 text-xs" : size === "icon" ? "h-9 w-9" : "h-10 px-4 text-[13px]", variant === "primary" && "bg-forest-900 text-white shadow-sm hover:bg-forest-800 hover:shadow-md", variant === "secondary" && "border border-[#dfe5dc] bg-white text-forest-900 hover:border-[#b9cabd] hover:bg-[#f8faf6]", variant === "ghost" && "text-[#66776d] hover:bg-[#eef2eb] hover:text-forest-900", variant === "danger" && "bg-red-50 text-red-700 hover:bg-red-100", variant === "gold" && "bg-[#e8d4a5] text-forest-950 hover:bg-[#dec38a]", className)}>{loading ? <LoaderCircle size={15} className="animate-spin" /> : children}</button>;
}

export function IconButton({ label, children, className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; children: ReactNode }) {
  return <button {...props} aria-label={label} title={label} className={cn("grid h-9 w-9 place-items-center rounded-lg text-[#718077] transition hover:bg-[#edf2eb] hover:text-forest-900", className)}>{children}</button>;
}

export function Modal({ open, onClose, title, description, children, size = "md" }: { open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode; size?: "sm" | "md" | "lg" | "xl" | "drawer" }) {
  const { t } = useI18n();
  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", handler);
    const previous = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", handler); document.body.style.overflow = previous; };
  }, [open, onClose]);
  return <AnimatePresence>{open && <motion.div className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
    <motion.button aria-label={t("ui.closeDialog")} className="absolute inset-0 bg-[#0b241c]/45 backdrop-blur-[3px]" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
    <motion.section role="dialog" aria-modal="true" aria-labelledby="modal-title" initial={{ opacity: 0, y: 20, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: .98 }} transition={{ type: "spring", stiffness: 360, damping: 30 }} className={cn("relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-[22px] bg-cream-50 shadow-2xl", size === "sm" ? "max-w-md" : size === "md" ? "max-w-xl" : size === "lg" ? "max-w-3xl" : size === "xl" ? "max-w-5xl" : "ms-auto h-full max-h-none max-w-lg rounded-none")}>
      <header className="flex items-start justify-between border-b border-[#e3e7df] px-5 py-5 sm:px-7"><div><h2 id="modal-title" className="font-display text-[25px] tracking-[-.02em] text-forest-950">{title}</h2>{description && <p className="mt-1 max-w-lg text-xs leading-5 text-[#7b867e]">{description}</p>}</div><IconButton label={t("common.close")} onClick={onClose} className="-me-2 -mt-1"><X size={19} /></IconButton></header>
      <div className="scroll-thin overflow-y-auto p-5 sm:p-7">{children}</div>
    </motion.section>
  </motion.div>}</AnimatePresence>;
}

export type FormField = { name: string; label: string; type?: "text" | "email" | "number" | "date" | "textarea" | "select" | "color" | "checkbox"; required?: boolean; options?: { value: string | number; label: string }[]; placeholder?: string; min?: number; max?: number; step?: number; help?: string; wide?: boolean };
function ResourceFormModalContent<K extends keyof SchoolData>({ open, onClose, resource, title, description, fields, initial, onSaved }: { open: boolean; onClose: () => void; resource: K; title: string; description?: string; fields: FormField[]; initial?: Record<string, unknown> | null; onSaved?: (row: SchoolData[K][number]) => void }) {
  const { t } = useI18n();
  const { saveResource, toast } = useSchool();
  const [values, setValues] = useState<Record<string, unknown>>(() => initial ?? {});
  const [saving, setSaving] = useState(false);
  const id = typeof initial?.id === "number" ? initial.id : undefined;
  async function submit(event: FormEvent) {
    event.preventDefault(); setSaving(true);
    const cleaned = Object.fromEntries(Object.entries(values).map(([key, value]) => {
      const field = fields.find((item) => item.name === key);
      if (field?.type === "number") return [key, value === "" ? null : Number(value)];
      if (["studentId", "teacherId", "classId", "parentId", "challengeId", "memorizationId", "userId"].includes(key)) return [key, value === "" || value === null ? null : Number(value)];
      return [key, value === "" ? null : value];
    }));
    const row = await saveResource(resource, cleaned, id);
    setSaving(false);
    if (row) { onClose(); onSaved?.(row); toast(id ? t("ui.changesSaved") : t("ui.recordCreated"), `${title} is now up to date.`); }
  }
  return <Modal open={open} onClose={onClose} title={title} description={description} size={fields.length > 7 ? "lg" : "md"}><form onSubmit={submit}>
    <div className="grid gap-4 sm:grid-cols-2">{fields.map((field) => <div key={field.name} className={cn((field.type === "textarea" || field.wide || field.type === "checkbox") && "sm:col-span-2")}>
      {field.type === "checkbox" ? <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-[#e0e5dd] bg-white p-3 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#1c4c3a]" checked={Boolean(values[field.name])} onChange={(event) => setValues({ ...values, [field.name]: event.target.checked })} /><span>{field.label}</span></label> : <><label className="label" htmlFor={`field-${field.name}`}>{field.label}{field.required && <span className="text-[#b47c32]"> *</span>}</label>{field.type === "textarea" ? <textarea id={`field-${field.name}`} className="input min-h-24 resize-y" required={field.required} placeholder={field.placeholder} value={String(values[field.name] ?? "")} onChange={(event) => setValues({ ...values, [field.name]: event.target.value })} /> : field.type === "select" ? <select id={`field-${field.name}`} className="input" required={field.required} value={String(values[field.name] ?? "")} onChange={(event) => setValues({ ...values, [field.name]: event.target.value })}><option value="">{t("ui.select")}</option>{field.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select> : <input id={`field-${field.name}`} className={cn("input", field.type === "color" && "h-11 p-1.5")} type={field.type ?? "text"} required={field.required} placeholder={field.placeholder} min={field.min} max={field.max} step={field.step} value={String(values[field.name] ?? "")} onChange={(event) => setValues({ ...values, [field.name]: event.target.value })} />}{field.help && <p className="mt-1.5 text-[11px] leading-4 text-[#8b958d]">{field.help}</p>}</>}
    </div>)}</div>
    <div className="mt-7 flex justify-end gap-2 border-t border-[#e5e8e1] pt-5"><Button type="button" variant="ghost" onClick={onClose}>{t("common.cancel")}</Button><Button type="submit" loading={saving}>{id ? t("ui.saveChanges") : t("ui.createRecord")}<ChevronRight size={15} /></Button></div>
  </form></Modal>;
}

export function ResourceFormModal<K extends keyof SchoolData>(props: Parameters<typeof ResourceFormModalContent<K>>[0]) {
  if (!props.open) return null;
  return <ResourceFormModalContent key={`${String(props.resource)}:${String(props.initial?.id ?? "new")}`} {...props} />;
}

export function DeleteButton({ resource, id, name, onDeleted }: { resource: keyof SchoolData; id: number; name: string; onDeleted?: () => void }) {
  const { t } = useI18n();
  const { deleteResource, toast } = useSchool();
  const [open, setOpen] = useState(false); const [loading, setLoading] = useState(false);
  async function remove() { setLoading(true); const ok = await deleteResource(resource, id); setLoading(false); if (ok) { setOpen(false); onDeleted?.(); toast(t("ui.recordDeleted"), name); } }
  return <><IconButton label={t("ui.deleteNamed", { name })} onClick={() => setOpen(true)} className="hover:bg-red-50 hover:text-red-700"><Trash2 size={15} /></IconButton><Modal open={open} onClose={() => setOpen(false)} title={t("common.confirmDelete")} size="sm"><div className="flex gap-3 rounded-xl bg-red-50 p-4 text-red-800"><AlertCircle className="mt-0.5 shrink-0" size={18} /><p className="text-sm leading-6"><strong>{name}</strong> will be removed. Linked learning records may prevent deletion; the original will be restored if the database rejects it.</p></div><div className="mt-6 flex justify-end gap-2"><Button variant="ghost" onClick={() => setOpen(false)}>{t("ui.keepRecord")}</Button><Button variant="danger" loading={loading} onClick={remove}>{t("ui.deletePermanently")}</Button></div></Modal></>;
}

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: "green" | "gold" | "red" | "blue" | "purple" | "neutral"; className?: string }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold leading-none", tone === "green" && "bg-[#e7f2e9] text-[#2d6b47]", tone === "gold" && "bg-[#f8efd9] text-[#94671e]", tone === "red" && "bg-[#fbe9e5] text-[#a74c3e]", tone === "blue" && "bg-[#e7f0f5] text-[#376a83]", tone === "purple" && "bg-[#f0eaf5] text-[#745389]", tone === "neutral" && "bg-[#eef0eb] text-[#68746b]", className)}>{children}</span>;
}

export function StatusBadge({ status }: { status: string }) {
  const { t } = useI18n();
  const normalized = status.toLowerCase();
  const tone = ["paid", "active", "completed", "memorized", "excellent", "present", "submitted"].some((item) => normalized.includes(item)) ? "green" : ["overdue", "absent", "urgent", "needs"].some((item) => normalized.includes(item)) ? "red" : ["pending", "learning", "late", "high", "progress"].some((item) => normalized.includes(item)) ? "gold" : "neutral";
  const label = status.replaceAll("-", " ");
  const translated = t(label);
  // Stored values are lower-case (paid, pending); the dictionary keys are capitalised.
  return <Badge tone={tone}>{translated === label ? t(label.charAt(0).toUpperCase() + label.slice(1)) : translated}</Badge>;
}

export function Avatar({ name, size = "md", className }: { name: string; size?: "sm" | "md" | "lg"; className?: string }) {
  const palette = ["bg-[#dfece3] text-[#2e654b]", "bg-[#f2e8d4] text-[#896729]", "bg-[#e5eaf1] text-[#4a617b]", "bg-[#eee5f0] text-[#74567c]"];
  const index = name.split("").reduce((sum, char) => sum + char.charCodeAt(0), 0) % palette.length;
  return <span className={cn("grid shrink-0 place-items-center rounded-full font-bold", palette[index], size === "sm" ? "h-8 w-8 text-[10px]" : size === "lg" ? "h-14 w-14 text-base" : "h-10 w-10 text-xs", className)}>{initials(name)}</span>;
}

export function SectionHeading({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: string; action?: ReactNode }) {
  return <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-end"><div>{eyebrow && <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[.17em] text-[#9a7b43]">{eyebrow}</p>}<h2 className="font-display text-[25px] leading-tight tracking-[-.025em] text-forest-950">{title}</h2>{description && <p className="mt-1.5 max-w-2xl text-[12px] leading-5 text-[#7c877f]">{description}</p>}</div>{action && <div className="flex shrink-0 items-center gap-2">{action}</div>}</div>;
}

export function EmptyState({ icon: Icon = Inbox, title, description, action }: { icon?: React.ComponentType<{ size?: number }>; title: string; description: string; action?: ReactNode }) {
  return <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#d9e0d6] bg-[#fafbf7] px-6 py-12 text-center"><span className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-[#eaf0e7] text-forest-700"><Icon size={21} /></span><h3 className="font-display text-xl text-forest-950">{title}</h3><p className="mt-2 max-w-sm text-xs leading-5 text-[#7f8a81]">{description}</p>{action && <div className="mt-5">{action}</div>}</div>;
}

export function Progress({ value, className, color = "#2f7154" }: { value: number; className?: string; color?: string }) {
  return <div className={cn("h-1.5 overflow-hidden rounded-full bg-[#e9ede5]", className)}><motion.div initial={{ width: 0 }} animate={{ width: `${Math.max(0, Math.min(100, value))}%` }} transition={{ duration: .65, ease: "easeOut" }} className="h-full rounded-full" style={{ background: color }} /></div>;
}

export function Toasts({ items, dismiss }: { items: { id: number; title: string; message?: string; tone?: "success" | "error" | "info" }[]; dismiss: (id: number) => void }) {
  const { t } = useI18n();
  return <div className="pointer-events-none fixed bottom-5 end-4 z-[120] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2 sm:end-6"><AnimatePresence>{items.map((item) => <motion.div layout key={item.id} initial={{ opacity: 0, x: 30, scale: .96 }} animate={{ opacity: 1, x: 0, scale: 1 }} exit={{ opacity: 0, x: 20 }} className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-white/10 bg-forest-950 p-4 text-white shadow-2xl"><span className={cn("mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full", item.tone === "error" ? "bg-red-400/20 text-red-200" : "bg-[#d8c18c]/15 text-[#e5cd99]")}>{item.tone === "error" ? <AlertCircle size={14} /> : <Check size={14} />}</span><div className="min-w-0 flex-1"><p className="text-[13px] font-semibold">{item.title}</p>{item.message && <p className="mt-1 text-[11px] leading-5 text-white/60">{item.message}</p>}</div><button onClick={() => dismiss(item.id)} className="text-white/40 hover:text-white" aria-label={t("ui.dismiss")}><X size={15} /></button></motion.div>)}</AnimatePresence></div>;
}

export function Tabs({ items, value, onChange }: { items: { id: string; label: string; count?: number }[]; value: string; onChange: (id: string) => void }) {
  return <div className="scroll-thin mb-6 flex gap-1 overflow-x-auto border-b border-[#e1e6dd]">{items.map((item) => <button key={item.id} onClick={() => onChange(item.id)} className={cn("relative flex shrink-0 items-center gap-2 px-4 py-3 text-xs font-semibold transition", value === item.id ? "text-forest-900" : "text-[#89928b] hover:text-forest-800")}>{item.label}{item.count !== undefined && <span className={cn("rounded-full px-1.5 py-0.5 text-[9px]", value === item.id ? "bg-[#e3ede3]" : "bg-[#eff1ed]")}>{item.count}</span>}{value === item.id && <motion.span layoutId="active-tab" className="absolute inset-x-2 bottom-[-1px] h-0.5 rounded-full bg-forest-700" />}</button>)}</div>;
}

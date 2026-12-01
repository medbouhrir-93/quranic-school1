"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Eraser, Pencil, RotateCcw, Trash2 } from "lucide-react";
import type { AqLang } from "@/lib/ahl-alquran/types";

type Point = { x: number; y: number };
type Stroke = { points: Point[]; color: string; width: number; erase: boolean };
const COLORS = ["#153c30", "#1d4ed8", "#dc2626", "#a16207", "#111827"];
const LABELS = {
  fr: { pen: "Stylo", eraser: "Gomme", undo: "Annuler", clear: "Effacer", save: "Exporter PNG", local: "Tableau local : non synchronisé entre les participants" },
  en: { pen: "Pen", eraser: "Eraser", undo: "Undo", clear: "Clear", save: "Export PNG", local: "Local board: not synchronized between participants" },
  ar: { pen: "قلم", eraser: "ممحاة", undo: "تراجع", clear: "مسح", save: "تصدير PNG", local: "سبورة محلية: لا تتزامن بين المشاركين" },
};

export function HalaqaWhiteboard({ lang, halaqaId, school = "ahl-alquran" }: { lang: AqLang; halaqaId: number; school?: "ahl-alquran" | "otrojah" }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<Stroke[]>([]);
  const active = useRef<Stroke | null>(null);
  const drawing = useRef(false);
  const [color, setColor] = useState(COLORS[0]);
  const [width, setWidth] = useState(3);
  const [erase, setErase] = useState(false);
  const [revision, setRevision] = useState(0);
  const [strokeCount, setStrokeCount] = useState(0);
  const t = LABELS[lang];
  const [canEdit, setCanEdit] = useState(false);
  const [status, setStatus] = useState("Connecting...");
  const serverRevision = useRef(0);
  const dirty = useRef(false);
  const pending = useRef(false);
  const endpoint = school === "otrojah" ? `/api/otrojah/whiteboard?classId=${halaqaId}` : `/api/ahl-alquran/whiteboard?halaqaId=${halaqaId}`;
  useEffect(() => {
    let cancelled = false;
    async function sync() {
      if (dirty.current || pending.current) return;
      try {
        const res = await fetch(endpoint, { cache: "no-store" });
        if (!res.ok) { if (!cancelled) setStatus("Access unavailable"); return; }
        const board = await res.json();
        if (cancelled) return;
        setCanEdit(Boolean(board.canEdit));
        setStatus("Connected · updates every 2 seconds");
        if (board.revision !== serverRevision.current) {
          serverRevision.current = board.revision;
          strokes.current = board.strokes;
          setStrokeCount(board.strokes.length);
          setRevision((n) => n + 1);
        }
      } catch { if (!cancelled) setStatus("Offline · retrying"); }
    }
    void sync();
    const timer = setInterval(() => void sync(), 2000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [endpoint]);
  const publish = async () => {
    if (!canEdit || pending.current) return;
    pending.current = true;
    dirty.current = true;
    try {
      const res = await fetch(endpoint, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ revision: serverRevision.current, strokes: strokes.current }) });
      if (res.ok) {
        const result = await res.json();
        serverRevision.current = result.revision;
        dirty.current = false;
        setStatus("Synced");
      } else {
        setStatus(res.status === 409 ? "Conflict · reload board to avoid overwriting" : "Save failed · retry");
      }
    } catch { setStatus("Save failed · retry"); }
    finally { pending.current = false; }
  };


  const render = useCallback(() => {
    const element = canvas.current;
    if (!element) return;
    const ctx = element.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, element.width, element.height);
    for (const stroke of [...strokes.current, ...(active.current ? [active.current] : [])]) {
      if (!stroke.points.length) continue;
      ctx.strokeStyle = stroke.erase ? "#ffffff" : stroke.color;
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = stroke.width;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
      if (stroke.points.length === 1) {
        ctx.arc(stroke.points[0].x, stroke.points[0].y, stroke.width / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        for (const point of stroke.points.slice(1)) ctx.lineTo(point.x, point.y);
        ctx.stroke();
      }
    }
  }, []);

  useEffect(() => { render(); }, [render, revision]);

  const point = (event: React.PointerEvent<HTMLCanvasElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * event.currentTarget.width / rect.width,
      y: (event.clientY - rect.top) * event.currentTarget.height / rect.height };
  };
  const start = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canEdit) return;
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = true;
    active.current = { points: [point(event)], color, width: erase ? 24 : width, erase };
    render();
  };
  const move = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || !active.current) return;
    active.current.points.push(point(event));
    render();
  };
  const finish = () => {
    if (active.current) {
      strokes.current.push(active.current);
      setStrokeCount(strokes.current.length);
    }
    active.current = null;
    drawing.current = false;
    setRevision((n) => n + 1);
    if (canEdit) void publish();
  };
  const undo = () => { strokes.current.pop(); setStrokeCount(strokes.current.length); setRevision((n) => n + 1); void publish(); };
  const clear = () => { strokes.current = []; active.current = null; setStrokeCount(0); setRevision((n) => n + 1); void publish(); };
  const download = () => {
    const element = canvas.current;
    if (!element) return;
    const anchor = document.createElement("a");
    anchor.download = "halaqa-tableau-blanc.png";
    anchor.href = element.toDataURL("image/png");
    anchor.click();
  };
  const btn = "inline-flex items-center gap-1.5 rounded-lg border border-[#dfe5dd] px-3 py-2 text-xs font-medium hover:bg-[#f2f5f0]";
  return (
    <div className="space-y-3" dir={lang === "ar" ? "rtl" : "ltr"}>
      <fieldset disabled={!canEdit} className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setErase(false)} aria-pressed={!erase} className={`${btn} ${!erase ? "bg-[#e5f2e8]" : ""}`}><Pencil size={15} />{t.pen}</button>
        <button type="button" onClick={() => setErase(true)} aria-pressed={erase} className={`${btn} ${erase ? "bg-[#e5f2e8]" : ""}`}><Eraser size={15} />{t.eraser}</button>
        {COLORS.map((value) => <button key={value} type="button" aria-label={value} aria-pressed={color === value} onClick={() => { setColor(value); setErase(false); }} className={`h-7 w-7 rounded-full border-2 ${color === value && !erase ? "ring-2 ring-offset-2 ring-[#11352a]" : ""}`} style={{ backgroundColor: value }} />)}
        <input type="range" min="2" max="12" value={width} onChange={(event) => setWidth(Number(event.target.value))} aria-label="Stroke width" />
        <button type="button" onClick={undo} disabled={strokeCount === 0} className={btn}><RotateCcw size={15} />{t.undo}</button>
        <button type="button" onClick={clear} className={btn}><Trash2 size={15} />{t.clear}</button>
        <button type="button" onClick={download} className={btn}><Download size={15} />{t.save}</button>
      </fieldset>
      <p role="status" className="text-xs text-[#647369]">{status}{!canEdit ? " · view only" : ""}</p>
      <canvas ref={canvas} width={1200} height={650} onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish}
        className="w-full rounded-xl border border-[#dfe5dd] bg-white shadow-inner" style={{ touchAction: "none", cursor: "crosshair", aspectRatio: "1200 / 650" }} />

    </div>
  );
}

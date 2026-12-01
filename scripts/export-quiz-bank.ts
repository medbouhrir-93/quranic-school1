#!/usr/bin/env node
/**
 * Exporte la banque de questionnaires pour relecture humaine.
 *
 * Pourquoi cet outil : les enseignants valident des questions, pas du code. Ce
 * script produit trois fichiers relisables à partir de la même source que le
 * semis (`src/lib/tajweed-quiz.ts`) :
 *
 *   docs/lot4/banque-items.html  — document imprimable (FR/EN/AR)
 *   docs/lot4/banque-items.csv   — tableur (BOM UTF-8 : Excel affiche l'arabe)
 *   docs/lot4/banque-items.json  — export complet pour le semis
 *
 * V5-6.18 : les noms de fichiers ne portent plus le nombre d'items. Le document
 * précédent s'appelait « banque-140-items » et serait devenu faux dès le premier
 * ajout de questions — un titre qui mentit est pire qu'un titre neutre.
 *
 * Usage :
 *   npx tsx scripts/export-quiz-bank.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildQuizBank, itemAudioUrl, type QuizFormat } from "../src/lib/tajweed-quiz";

const OUT_DIR = join(process.cwd(), "docs", "lot4");
const bank = buildQuizBank();

const FORMAT_LABEL: Record<QuizFormat, string> = {
  identify_variant: "1 · Identifier la variante",
  measure: "2 · Mesurer (nombre de temps)",
  listen_name: "3 · Écouter et nommer (Al-Husary)",
  find_error: "4 · Trouver l'erreur",
  justify: "5 · Justifier (corrigé par l'enseignant)",
  true_false: "6 · Vrai ou faux",
  matching: "7 · Association (relier l'extrait à sa règle)",
};

const esc = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function summarise(values: string[]) {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

function renderSections() {
  return (Object.keys(FORMAT_LABEL) as QuizFormat[])
    .map((format) => {
      const items = bank.filter((item) => item.format === format);
      const rows = items
        .map((item, index) => {
          const options = item.options
            .map((option, i) => {
              const good = i === item.correctIndex;
              return `<li style="margin:2px 0;${good ? "font-weight:700;color:#0a6b3d" : "color:#333"}">${good ? "✓ " : ""}${esc(option.fr)} <span dir="rtl" lang="ar" style="color:#777">· ${esc(option.ar)}</span></li>`;
            })
            .join("");
          const pairs = item.pairs?.length
            ? `<table style="border-collapse:collapse;font-size:13px">${item.pairs
                .map(
                  (pair) =>
                    `<tr><td style="padding:2px 8px 2px 0">${esc(pair.left.fr)}</td><td style="padding:2px 0;color:#0a6b3d;font-weight:700">→ ${esc(pair.right?.fr ?? "")}</td></tr>`,
                )
                .join("")}</table>`
            : "";
          const answer = pairs
            ? pairs
            : options
              ? `<ol style="margin:0;padding-left:16px;font-size:13px">${options}</ol>`
              : `<div style="font-size:13px;color:#0a6b3d"><b>Réponse attendue :</b> ${esc(item.answerText?.fr ?? "")}</div>`;
          return `<tr>
  <td style="padding:8px 10px;border-bottom:1px solid #eee;color:#999;vertical-align:top">${index + 1}</td>
  <td style="padding:8px 10px;border-bottom:1px solid #eee;vertical-align:top">
    <div style="font-weight:600">${esc(item.prompt.fr)}</div>
    <div style="color:#555;font-size:13px">${esc(item.prompt.en)}</div>
    <div dir="rtl" lang="ar" style="color:#111;font-size:17px;margin-top:4px">${esc(item.prompt.ar)}</div>
  </td>
  <td style="padding:8px 10px;border-bottom:1px solid #eee;vertical-align:top">${answer}</td>
  <td style="padding:8px 10px;border-bottom:1px solid #eee;font-size:12px;color:#666;vertical-align:top;white-space:nowrap">
    ${esc(item.rule)}${item.variant ? ` · ${esc(item.variant)}` : ""}<br>${item.mora ? `${item.mora} temps<br>` : ""}${item.globalAyah ? `v. ${item.globalAyah}` : ""}
  </td>
</tr>`;
        })
        .join("");
      return `<h2 style="margin:34px 0 6px;font-size:19px;border-bottom:2px solid #0a6b3d;padding-bottom:6px">${FORMAT_LABEL[format]} <span style="font-weight:400;color:#666;font-size:14px">— ${items.length} questions</span></h2>
<table style="width:100%;border-collapse:collapse;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:14px">
  <thead><tr style="text-align:left;color:#666;font-size:12px;text-transform:uppercase;letter-spacing:.04em">
    <th style="padding:6px 10px;width:34px">#</th><th style="padding:6px 10px">Question</th><th style="padding:6px 10px;width:34%">Réponse</th><th style="padding:6px 10px;width:110px">Règle</th>
  </tr></thead><tbody>${rows}</tbody></table>`;
    })
    .join("");
}

function renderHtml() {
  const byRule = summarise(bank.map((item) => item.rule))
    .map(([rule, n]) => `<li><b>${esc(rule)}</b> : ${n} questions</li>`)
    .join("");
  const byVariant = summarise(bank.map((item) => `${item.rule}:${item.variant ?? "—"}`))
    .map(([key, n]) => `<li style="font-size:13px;color:#444">${esc(key)} → ${n}</li>`)
    .join("");
  const firstListen = bank.find((item) => item.format === "listen_name");
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Banque de questionnaires — ${bank.length} items</title></head>
<body style="margin:0;padding:32px;background:#fafafa;color:#111;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;line-height:1.5">
<div style="max-width:1180px;margin:0 auto;background:#fff;padding:28px 32px 40px;border:1px solid #e5e5e5">
<h1 style="margin:0 0 4px;font-size:24px">Banque de questionnaires de Tajwid — ${bank.length} items</h1>
<p style="margin:0 0 18px;color:#555">Ahl Al-Quran · adultes · générée automatiquement depuis le mushaf · toutes les questions sont en <code>draft</code> : aucune n'est visible d'un élève avant double validation.</p>
<div style="background:#fff8e6;border-left:4px solid #d9a400;padding:12px 14px;margin:0 0 20px;font-size:14px">
<b>Statut :</b> à valider par les enseignants → puis publication par la direction. Un item publié porte <code>approved_by</code> et <code>published_by</code>.
</div>
<div style="display:flex;gap:32px;flex-wrap:wrap;margin-bottom:8px">
<ul style="margin:0;padding-left:18px;font-size:14px"><li style="list-style:none;font-weight:700;margin-bottom:4px">Par règle</li>${byRule}</ul>
<ul style="margin:0;padding-left:18px"><li style="list-style:none;font-weight:700;margin-bottom:4px">Par variante</li>${byVariant}</ul>
</div>
${renderSections()}
<p style="margin-top:36px;font-size:12px;color:#777">Écoute : les questions « écouter et nommer » pointent vers Al-Husary (${esc(firstListen ? itemAudioUrl(firstListen) ?? "" : "")}). Aucune de ces questions ne mesure la prononciation d'un élève : le questionnaire mesure la connaissance, le Studio mesure la récitation.</p>
</div></body></html>`;
}

const csvEscape = (value: string) => `"${value.replace(/"/g, '""')}"`;

function renderCsv() {
  const header = ["#", "format", "regle", "variante", "sourate", "verset", "verset_global", "mot", "mora", "question_fr", "options_fr", "bonne_reponse_fr", "reponse_attendue", "audio", "statut"];
  const lines = [header.join(",")];
  bank.forEach((item, index) => {
    lines.push(
      [
        String(index + 1),
        item.format,
        item.rule,
        item.variant ?? "",
        item.surah ? String(item.surah) : "",
        item.ayah ? String(item.ayah) : "",
        item.globalAyah ? String(item.globalAyah) : "",
        item.quranicWord ?? "",
        item.mora ? String(item.mora) : "",
        item.prompt.fr,
        item.options.map((option) => option.fr).join(" | "),
        item.pairs?.length
          ? item.pairs.map((pair) => `${pair.left.fr} → ${pair.right?.fr ?? ""}`).join(" | ")
          : item.correctIndex === null ? "" : item.options[item.correctIndex]?.fr ?? "",
        item.answerText?.fr ?? "",
        itemAudioUrl(item) ?? "",
        "draft",
      ]
        .map(csvEscape)
        .join(","),
    );
  });
  // BOM : Excel FR ouvre l'arabe correctement.
  return "\uFEFF" + lines.join("\r\n");
}

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(join(OUT_DIR, "banque-items.json"), JSON.stringify({ generatedAt: new Date().toISOString().slice(0, 10), count: bank.length, items: bank }, null, 2), "utf8");
writeFileSync(join(OUT_DIR, "banque-items.html"), renderHtml(), "utf8");
writeFileSync(join(OUT_DIR, "banque-items.csv"), renderCsv(), "utf8");
console.log(`${bank.length} items exportés dans ${OUT_DIR} (html, csv, json)`);

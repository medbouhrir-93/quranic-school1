"use client";

import { useState } from "react";
import { FileAudio, MessageSquareText, Mic } from "lucide-react";
import { useSchool } from "@/components/school-context";
import type { Recording } from "@/lib/types";
import type { RecitationAnalysis } from "@/lib/recitation";
import { Button, EmptyState, ResourceFormModal, SectionHeading } from "@/components/ui";
import { cn, formatDate } from "@/lib/utils";

export function RecordingHistory({ recordings, onRecord }: { recordings: Recording[]; onRecord: () => void }) {
  const { user } = useSchool();
  const [feedbackFor, setFeedbackFor] = useState<Recording | null>(null);
  const canAssess = user.role === "admin" || user.role === "teacher";
  return (
    <section className="card p-5 sm:p-6">
      <SectionHeading eyebrow="Recitation portfolio" title="Previous recordings & analyses" description="Audio, transcripts and teacher feedback remain attached to the learner’s journey." />
      {recordings.length ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {recordings.map((item) => {
            const analysis = item.analysis as RecitationAnalysis | null;
            return (
              <article key={item.id} className="rounded-2xl border border-[#e2e7de] p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-sm font-semibold">{item.surahName} · Ayah {item.ayah}</p>
                    <p className="mt-1 text-[10px] text-[#89938b]">{formatDate(item.createdAt)} · {item.duration || "—"} sec</p>
                  </div>
                  {analysis ? <span className={cn("font-display text-2xl", analysis.accuracy >= 85 ? "text-forest-700" : "text-[#a86d37]")}>{analysis.accuracy}%</span> : null}
                </div>
                {item.audioData ? (
                  <audio controls preload="none" src={item.audioData} className="mt-4 h-9 w-full" />
                ) : (
                  <div className="mt-4 flex items-center gap-2 rounded-lg bg-[#f2f4ef] px-3 py-2 text-[10px] text-[#879189]"><FileAudio size={13} />Seeded transcript · no audio attachment</div>
                )}
                <div className="arabic mt-4 rounded-xl bg-[#faf7ee] p-3 text-end text-lg leading-8">{item.transcript}</div>
                {analysis ? <p className="mt-3 text-[10px] leading-5 text-[#7d887f]">{analysis.correctWords} of {analysis.totalWords} words correct · {analysis.issues.length} issues marked</p> : null}
                {item.teacherFeedback ? <div className="mt-3 rounded-xl bg-[#eaf2e6] p-3 text-[10px] leading-5 text-[#5d725f]">Teacher feedback: {item.teacherFeedback}</div> : null}
                {canAssess && <Button size="sm" variant="ghost" className="mt-2 -ms-2" onClick={() => setFeedbackFor(item)}><MessageSquareText size={13} />{item.teacherFeedback ? "Edit assessment" : "Add teacher assessment"}</Button>}
              </article>
            );
          })}
        </div>
      ) : (
        <EmptyState icon={Mic} title="No recordings yet" description="Record an Ayah in the recitation checker. The audio and word analysis will be saved here for reflection and teacher feedback." action={<Button onClick={onRecord}><Mic size={14} />Record first Ayah</Button>} />
      )}
      <ResourceFormModal open={!!feedbackFor} onClose={() => setFeedbackFor(null)} resource="recordings" title="Evaluate student recitation" description={feedbackFor ? `${feedbackFor.surahName} · Ayah ${feedbackFor.ayah}. Feedback is visible to the student and family.` : undefined} initial={feedbackFor as unknown as Record<string, unknown>} fields={[{ name: "teacherFeedback", label: "Teacher assessment", type: "textarea", required: true, placeholder: "Name what was accurate, the exact issue heard, and one next practice step…", wide: true }]} />
    </section>
  );
}

"use client";

import { useState } from "react";
import { useI18n } from "@/i18n/provider";
import { Award, Bell, BookCheck, BookOpen, Check, ChevronRight, Download, HeartHandshake, MailCheck, MessageSquareText, Sparkles, Users } from "lucide-react";
import { useSchool } from "@/components/school-context";
import { authFetch } from "@/lib/client-session";
import { Badge, Button, EmptyState, Progress, SectionHeading, StatusBadge } from "@/components/ui";
import { downloadCsv, formatDate } from "@/lib/utils";
import { StudentAttendancePanel } from "@/components/attendance/student-attendance-panel";
import { localDate } from "@/lib/planner";

export function FamilyView() {
  const { t } = useI18n();
  const { user, data, setData, activeStudent, learningAction, toast, navigate } = useSchool();
  const [busy, setBusy] = useState(false);
  const notifications = data.notifications.filter((item) => item.userId === user.id || item.studentId === activeStudent.id || user.role === "admin").sort((a,b) => b.id-a.id);
  const familyChallenge = data.challenges.find((item) => item.type === "family");
  const entry = data.challengeEntries.find((item) => item.challengeId === familyChallenge?.id && item.studentId === activeStudent.id);
  const memories = data.memorizations.filter((item) => item.studentId === activeStudent.id);
  const completed = data.revisions.filter((item) => item.studentId === activeStudent.id && item.completedAt).sort((a,b) => b.id-a.id);
  const evaluations = data.evaluations.filter((item) => item.studentId === activeStudent.id && item.comments).sort((a,b) => b.id-a.id);
  const weeklyRevisions = completed.filter((item) => item.scheduledFor >= localDate(-7));
  const weeklyAttendance = data.attendance.filter((item) => item.studentId === activeStudent.id && item.date >= localDate(-7));
  const attendanceRate = weeklyAttendance.length ? Math.round(weeklyAttendance.filter((item) => ["present","late"].includes(item.status)).length/weeklyAttendance.length*100) : 0;
  const achievements = data.achievements.filter((item) => item.studentId === activeStudent.id).sort((a,b) => b.id-a.id);
  const goal = data.dailyGoals.find((item) => item.studentId === activeStudent.id && item.date === localDate());
  const gameSessions = data.qgSessions.filter((s) => s.studentId === activeStudent.id).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const tajweedMastery = data.qgTopicMastery.filter((m) => m.studentId === activeStudent.id);
  const openGameAssignments = data.qgAssignments.filter((a) => a.studentId === activeStudent.id || (a.classId !== null && a.classId === activeStudent.classId));
  async function checkIn() {
    if (!familyChallenge) return; setBusy(true);
    const result = entry ? await learningAction("challenge-progress", { entryId: entry.id }) : await learningAction("join-challenge", { challengeId: familyChallenge.id, studentId: activeStudent.id, participantName: `${activeStudent.name.split(" ").at(-1)} Family`, note: `Started a shared Quran habit with ${activeStudent.name}.` });
    setBusy(false);
    if (result) toast(entry ? "Family session checked in" : "Family challenge joined", result.completed ? "Seven evenings complete — your family earned this celebration!" : "Ten shared minutes today. Your progress has been saved.");
  }
  async function markRead(id: number) {
    const previous = data.notifications;
    setData((current) => ({...current,notifications:current.notifications.map((item) => item.id===id?{...item,read:true}:item)}));
    try { const response = await authFetch("/api/notifications",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id})}); if(!response.ok) throw new Error(); } catch { setData((current) => ({...current,notifications:previous})); toast(t("Could not update notification"),"Please try again.","error"); }
  }
  function exportWeekly() { downloadCsv(`${activeStudent.name.replaceAll(" ","-")}-family-week.csv`, [["Noor family weekly report",activeStudent.name],["Week starting",localDate(-7)],["Completed revisions",weeklyRevisions.length],["Quran Games completed",gameSessions.length],["Attendance",`${attendanceRate}%`],["Current streak",activeStudent.streak],["Memorised pages",activeStudent.memorizedPages],[],["Teacher feedback"],...evaluations.map((item) => [formatDate(item.scheduledFor),item.surahName,item.comments])]); }
  return <div className="space-y-6">
    <section className="relative overflow-hidden rounded-[22px] bg-[#efe7d7] p-6 sm:p-8"><div className="absolute -end-10 -top-20 h-64 w-64 rounded-full border border-[#b49255]/15"/><div className="relative grid gap-6 lg:grid-cols-[1fr_330px] lg:items-center"><div><p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.17em] text-[#987239]"><HeartHandshake size={15}/>{t("Family Quran Challenge")}</p><h2 className="mt-3 font-display text-[30px] leading-tight tracking-[-.03em]">{t("Grow a Quran habit")}<em className="font-normal text-[#9b783c]">together.</em></h2><p className="mt-3 max-w-xl text-[11px] leading-6 text-[#7d7463]">{familyChallenge?.description} Listening counts. Gentle prompting counts. Making space for one another counts.</p><div className="mt-5 flex flex-wrap gap-2"><Button onClick={checkIn} loading={busy}>{entry ? <><Check size={14}/>{t("Check in today’s family session")}</> : <><Users size={14}/>{t("Join seven evenings together")}</>}</Button><Button variant="secondary" onClick={exportWeekly}><Download size={14}/>{t("Weekly family report")}</Button></div></div><div className="rounded-2xl border border-[#d9c8a8] bg-white/45 p-5"><div className="flex items-end justify-between"><div><p className="text-[10px] uppercase tracking-wider text-[#8f7c5b]">{t("Your shared evenings")}</p><p className="mt-2 font-display text-4xl">{entry?.progress ?? 0}<span className="text-lg text-[#9b8e77]">/{familyChallenge?.target ?? 7}</span></p></div><HeartHandshake size={32} className="text-[#b39154]"/></div><Progress value={(entry?.progress ?? 0)/(familyChallenge?.target??7)*100} className="mt-4" color="#af8845"/><p className="mt-3 text-[10px] leading-5 text-[#857963]">{entry ? entry.note : "Join to begin your family’s seven-evening intention."}</p></div></div></section>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[{label: t("Today\u2019s Hifz"),value:`${goal?.memorizedCompleted??0}/${goal?.memorizationTarget??0}`,note:"Ayahs completed",icon:BookOpen},{label: t("Today\u2019s Morajaa"),value:`${goal?.revisedCompleted??0}/${goal?.revisionTarget??0}`,note:"Ayahs completed",icon:BookCheck},{label: t("This week"),value:weeklyRevisions.length,note:"Revision sessions finished",icon:Check},{label: t("Attendance"),value:`${attendanceRate}%`,note:"Across recent sessions",icon:Users}].map((item) => <div key={item.label} className="card p-5"><div className="flex items-center justify-between"><p className="text-[10px] text-[#879189]">{item.label}</p><item.icon size={15} className="text-[#aa8546]"/></div><p className="mt-2 font-display text-3xl">{item.value}</p><p className="mt-1 text-[9px] text-[#9aa29b]">{item.note}</p></div>)}</div>
    <section className="card p-5 sm:p-6">
      <SectionHeading
        eyebrow={t("Interactive Learning")}
        title={t("Quran Games & Tajweed Progress")}
        description={`${activeStudent.name} has completed ${gameSessions.length} learning games. View Tajweed mastery, recommended exercises, and open assigned activities.`}
        action={<Button size="sm" onClick={() => navigate("quran-games")}>{t("Open Quran Games")}<ChevronRight size={13} /></Button>}
      />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#0F4C3A]">{t("Tajweed Topic Mastery")}</p>
          {tajweedMastery.length ? tajweedMastery.slice(0, 5).map((m) => {
            const total = m.correct + m.wrong;
            const pct = total ? Math.round((m.correct / total) * 100) : 0;
            const topic = data.qgTopics.find((tp) =>tp.slug === m.topicSlug);
            return (<div key={m.id}>
                <div className="flex justify-between text-xs"><span className="font-semibold">{topic?.titleEn ?? m.topicSlug}</span><span className="text-[11px] font-bold text-[#0F4C3A]">{pct}%</span></div>
                <Progress value={pct} className="mt-1.5" color={pct >= 75 ? "#0F4C3A" : "#D99B26"} />
              </div>
            );
          }) : <p className="text-xs text-[#7c877f]">{t("No Tajweed games completed yet — start with Spin the Wheel or Madd Measure.")}</p>}
        </div>

        <div className="space-y-2.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#0D9488]">{t("Recent Games Completed")}</p>
          {gameSessions.length ? gameSessions.slice(0, 4).map((s) => (
            <div key={s.id} className="flex items-center justify-between rounded-xl border border-[#e6ebe4] px-3 py-2 text-xs">
              <div><p className="font-semibold capitalize">{s.gameKey.replace(/-/g, " ")}</p><p className="text-[10px] text-[#879189]">{formatDate(s.createdAt, { month: "short", day: "numeric" })} · {s.accuracy}% accuracy</p></div>
              <Badge tone="green">+{s.xpEarned} XP</Badge>
            </div>
          )) : <p className="text-xs text-[#7c877f]">{t("Completed games and XP earned will appear here.")}</p>}
        </div>

        <div className="space-y-2.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#92400e]">{t("Assigned Games & Reminders")}</p>
          {openGameAssignments.length ? openGameAssignments.slice(0, 3).map((a) => (
            <div key={a.id} className="rounded-xl border border-[#fde68a] bg-[#fffbeb] p-3 text-xs">
              <p className="font-bold capitalize text-[#92400e]">{a.gameKey.replace(/-/g, " ")} {a.dueDate ? `· Due ${formatDate(a.dueDate, { month: "short", day: "numeric" })}` : ""}</p>
              <p className="mt-1 text-[10px] text-[#785a22]">{a.note || "Assigned by teacher — practice together at home."}</p>
            </div>
          )) : <p className="text-xs text-[#7c877f]">{t("All assigned Quran Games are up to date!")}</p>}
        </div>
      </div>
    </section>
    <div className="grid gap-6 xl:grid-cols-[1fr_.9fr]"><section className="card p-5 sm:p-6"><SectionHeading eyebrow={t("Daily connection")} title={t("Notifications & reminders")} description={t("Plans, incomplete-task reminders, teacher feedback and milestone celebrations arrive here.")}/>{notifications.length ? <div className="space-y-3">{notifications.slice(0,8).map((item) => <button key={item.id} onClick={() => !item.read&&markRead(item.id)} className={`flex w-full gap-3 rounded-xl border p-3.5 text-start ${item.read?"border-[#e6e9e2] bg-white":"border-[#d7e2d3] bg-[#f0f5ec]"}`}><span className={`mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-lg ${item.type==="milestone"?"bg-[#f6ead1] text-[#a57930]":"bg-[#e4ede1] text-forest-700"}`}>{item.type==="milestone"?<Award size={14}/>:<Bell size={14}/>}</span><span className="min-w-0 flex-1"><span className="block text-xs font-semibold">{item.title}</span><span className="mt-1.5 block text-[10px] leading-5 text-[#78847b]">{item.body}</span><span className="mt-2 block text-[9px] uppercase tracking-wide text-[#9ba39b]">{formatDate(item.createdAt,{month:"short",day:"numeric"})} · {item.read?"Read":"Tap to mark read"}</span></span></button>)}</div> : <EmptyState icon={MailCheck} title={t("No family updates yet")} description={t("Daily tasks, reminders and milestones will arrive here automatically.")}/>}</section>
      <section className="card p-5 sm:p-6"><SectionHeading eyebrow={t("From the teaching circle")} title={t("Teacher feedback")} description={t("Specific observations and the next useful action for home.")}/>{evaluations.length ? <div className="space-y-4">{evaluations.slice(0,4).map((item) => <article key={item.id} className="rounded-xl border border-[#e3e7df] p-4"><div className="flex items-center justify-between"><div><p className="text-xs font-semibold">{item.surahName}</p><p className="mt-1 text-[9px] text-[#929b93]">{data.staff.find((staff) => staff.id===item.teacherId)?.name} · {formatDate(item.scheduledFor)}</p></div>{item.score!==null&&<span className="font-display text-2xl text-forest-700">{item.score}%</span>}</div><p className="mt-3 text-[10px] leading-5 text-[#748077]">{item.comments}</p>{item.mistakes&&<p className="mt-2 rounded-lg bg-[#f8f1e3] p-2.5 text-[9px] leading-4 text-[#87775a]"><strong>{t("Observed:")}</strong> {item.mistakes}</p>}</article>)}</div> : <EmptyState icon={MessageSquareText} title={t("No written feedback yet")} description={t("Completed teacher evaluations will be shared here.")}/>}</section></div>
    <div className="grid gap-6 lg:grid-cols-2"><section className="card p-5 sm:p-6"><SectionHeading eyebrow={t("Memorisation library")} title={t("Surahs & passages at home")} action={<Button size="sm" variant="ghost" onClick={() => navigate("learning")}>{t("Full tracker")}<ChevronRight size={12}/></Button>}/>{memories.length ? <div className="space-y-3">{memories.map((memory) => <div key={memory.id} className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-xl bg-[#eaf1e6] text-forest-700"><BookOpen size={15}/></span><div className="min-w-0 flex-1"><div className="flex justify-between"><p className="text-xs font-semibold">{memory.surahName} <span className="font-normal text-[#929b93]">{memory.fromAyah}–{memory.toAyah}</span></p><span className="text-[10px] font-semibold">{memory.mastery}%</span></div><Progress value={memory.mastery} className="mt-2"/></div><StatusBadge status={memory.status}/></div>)}</div> : <EmptyState icon={BookOpen} title={t("No passages tracked")} description={t("Your child’s memorised Surahs and Ayah ranges will appear here.")}/>}</section><section className="card p-5 sm:p-6"><SectionHeading eyebrow={t("Recent celebrations")} title={t("Personal achievements")}/>{achievements.length ? <div className="space-y-4">{achievements.slice(0,5).map((item) => <div key={item.id} className="flex gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#f6ecd8] text-[#aa7c32]"><Sparkles size={16}/></span><div><p className="text-xs font-semibold">{item.title}</p><p className="mt-1 text-[10px] leading-4 text-[#879189]">{item.description}</p><p className="mt-1 text-[9px] text-[#a17c3b]">{formatDate(item.earnedAt)} · +{item.points} points</p></div></div>)}</div> : <EmptyState icon={Award} title={t("Celebrations ahead")} description={t("Surah, Juz and consistency milestones will be celebrated here.")}/>}<div className="mt-5"><h3 className="mb-3 text-[11px] font-semibold">{t("Recently completed Morajaa")}</h3>{completed.slice(0,3).map((item) => <div key={item.id} className="flex items-center justify-between border-t border-[#edf0e9] py-2.5 text-[10px]"><span>{item.title}</span><StatusBadge status={item.result??"completed"}/></div>)}</div></section><StudentAttendancePanel studentId={activeStudent.id} role={user.role} compact /></div>
  </div>;
}

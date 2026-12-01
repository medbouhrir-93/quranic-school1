export type PlanMemory = {
  id: number;
  studentId: number;
  surahName: string;
  fromAyah: number;
  toAyah: number;
  mastery: number;
  difficulty: number;
  lapses: number;
  nextReview: string;
  lastRecited: string | null;
};

export type RevisionRecommendation = PlanMemory & {
  urgency: number;
  priority: "urgent" | "high" | "normal";
  reason: string;
  daysDue: number;
};

export function localDate(offset = 0) {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to = localDate()) {
  const start = new Date(`${from}T12:00:00Z`).getTime();
  const end = new Date(`${to}T12:00:00Z`).getTime();
  return Math.round((end - start) / 86400000);
}

export function buildRevisionQueue(memories: PlanMemory[]): RevisionRecommendation[] {
  return memories
    .map<RevisionRecommendation>((memory) => {
      const daysDue = daysBetween(memory.nextReview);
      const overdue = Math.max(0, daysDue);
      const urgency = Math.round(
        overdue * 5 + (100 - memory.mastery) * 0.42 + memory.difficulty * 5 + memory.lapses * 14,
      );
      const reasons: string[] = [];
      if (overdue > 0) reasons.push(`${overdue} day${overdue === 1 ? "" : "s"} overdue`);
      if (memory.mastery < 65) reasons.push(`mastery is ${memory.mastery}%`);
      if (memory.lapses > 0) reasons.push(`${memory.lapses} previous lapse${memory.lapses === 1 ? "" : "s"}`);
      if (memory.difficulty >= 4) reasons.push("marked challenging");
      return {
        ...memory,
        daysDue,
        urgency,
        priority: urgency >= 75 ? "urgent" : urgency >= 45 ? "high" : "normal",
        reason: reasons.length ? reasons.join(" · ") : "Spaced repetition is due",
      };
    })
    .sort((a, b) => b.urgency - a.urgency);
}

export function nextInterval(mastery: number, difficulty: number, lapses: number) {
  const base = mastery >= 90 ? 21 : mastery >= 80 ? 10 : mastery >= 65 ? 5 : mastery >= 45 ? 2 : 1;
  return Math.max(1, Math.round(base - (difficulty - 3) * 0.8 - lapses * 0.6));
}

export function recommendedDailyPlan(input: {
  level: string;
  averageMastery: number;
  attendanceRate: number;
  currentNewTarget: number;
  currentRevisionTarget: number;
}) {
  const levelBase = input.level === "Advanced" ? 7 : input.level === "Intermediate" ? 5 : 3;
  const readiness = Math.round(input.averageMastery * 0.65 + input.attendanceRate * 0.35);
  const adjustment = readiness >= 85 ? 1 : readiness < 55 ? -1 : 0;
  const proposed = levelBase + adjustment;
  const newTarget = Math.max(1, Math.min(12, input.currentNewTarget ? Math.round(input.currentNewTarget * 0.35 + proposed * 0.65) : proposed));
  const proposedRevision = newTarget * (input.averageMastery < 65 ? 4 : 3) + (input.attendanceRate < 80 ? 2 : 0);
  const revisionTarget = Math.max(newTarget * 2, input.currentRevisionTarget ? Math.round(input.currentRevisionTarget * 0.35 + proposedRevision * 0.65) : proposedRevision);
  const focus = input.averageMastery < 60
    ? "Repair weak passages before adding new Hifz"
    : input.attendanceRate < 80
      ? "Short, consistent sessions and attendance"
      : readiness > 85
        ? "Fluent long-session Morajaa"
        : "Accurate Hifz with same-day revision";
  return { newTarget, revisionTarget, readiness, focus };
}

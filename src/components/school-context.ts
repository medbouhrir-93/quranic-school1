"use client";

import { createContext, useContext } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { Achievement, Goal, LearningPlan, Memory, Revision, SchoolData, Student, User, ChallengeEntry } from "@/lib/types";

export type LearningResult = {
  revision?: Revision; memory?: Memory; goal?: Goal; student?: Student; plan?: LearningPlan;
  achievement?: Achievement | null; entry?: ChallengeEntry; earned?: number; completed?: boolean;
};
export type ToastMessage = { id: number; title: string; message?: string; tone?: "success" | "error" | "info" };
export type SchoolContextValue = {
  user: User; data: SchoolData; setData: Dispatch<SetStateAction<SchoolData>>;
  activeStudent: Student; setActiveStudentId: (id: number) => void;
  navigate: (view: string) => void;
  saveResource: <K extends keyof SchoolData>(resource: K, values: Record<string, unknown>, id?: number) => Promise<SchoolData[K][number] | null>;
  deleteResource: (resource: keyof SchoolData, id: number) => Promise<boolean>;
  learningAction: (action: string, values?: Record<string, unknown>) => Promise<LearningResult | null>;
  toast: (title: string, message?: string, tone?: ToastMessage["tone"]) => void;
};
export const SchoolContext = createContext<SchoolContextValue | null>(null);
export function useSchool() {
  const value = useContext(SchoolContext);
  if (!value) throw new Error("useSchool must be used inside DashboardApp");
  return value;
}

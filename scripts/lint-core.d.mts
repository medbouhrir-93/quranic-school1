export function isStrayFile(relativePath: string): boolean;

export function summarize(
  results: {
    filePath: string;
    messages: { severity: number; ruleId: string | null; line?: number; column?: number; message: string }[];
  }[],
  cwd?: string,
): {
  filesLinted: number;
  totals: { errors: number; warnings: number };
  byRule: { rule: string; count: number }[];
  byFile: { key: string; errors: number; warnings: number; total: number; stray: boolean }[];
  stray: { key: string; errors: number; warnings: number; total: number; stray: boolean }[];
  messages: { file: string; line: number; column: number; rule: string; severity: "error" | "warning"; message: string }[];
};

export function firstProblems(
  messages: { file: string; line: number; column: number; rule: string; severity: "error" | "warning"; message: string }[],
  limit?: number,
): { file: string; line: number; column: number; rule: string; severity: "error" | "warning"; message: string }[];

export function missingRuleDefinitions(
  messages: { file: string; message: string }[],
): { rule: string; count: number; files: string[] }[];

export function secondaryTrees(
  files: { key: string; errors: number; warnings: number }[],
): { root: string; problems: number; files: number }[];

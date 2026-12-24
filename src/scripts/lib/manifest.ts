import data from '../../data/generated/manifest.json';
export type Item = { i: string; t: string; u: string; m: number; r: string; d?: string };
export type Prob = { i: string; t: string; u: string; r: string; df: 'Easy' | 'Medium' | 'Hard'; k: 'code' | 'question' };
export const lessons = data.lessons as Item[];
export const labs = data.labs as Item[];
export const problems = data.problems as Prob[];
/** Plans from the Get started page: "area:level" -> label, optional path id, and module prefixes in reading order. */
export type Start = { label: string; path?: string; p: string[] };
export const starts = (data as unknown as { starts: Record<string, Start> }).starts;

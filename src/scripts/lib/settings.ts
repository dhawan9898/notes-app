// Reader preferences. The same values are applied before first paint by the inline script in Base.astro.
// `goal` is the reader's plan from the Get started page (/start/): what they want to learn and how much they know. It is resolved to
// lessons through manifest.starts (scripts/build-data.mjs), so renaming lessons never invalidates it.
import { createStore, isObj } from './store';

export const AREAS = ['c', 'dsa', 'linux', 'networking', 'all'] as const;
export const LEVELS = ['new', 'some', 'pro'] as const;
export type Goal = { area: (typeof AREAS)[number]; level: (typeof LEVELS)[number] };
export type Settings = { theme: 'system' | 'light' | 'dark'; text: 's' | 'm' | 'l'; motion: 'system' | 'reduce'; goal: Goal | null };
const empty = (): Settings => ({ theme: 'system', text: 'm', motion: 'system', goal: null });
export const isGoal = (g: unknown): g is Goal => isObj(g) && (AREAS as readonly string[]).includes(g.area as string) && (LEVELS as readonly string[]).includes(g.level as string);
// `goal` may be missing (backups exported before version 2) or null (no plan yet)
const check = (d: unknown): d is Settings => isObj(d) && ['system', 'light', 'dark'].includes(d.theme as string) && ['s', 'm', 'l'].includes(d.text as string) && ['system', 'reduce'].includes(d.motion as string) && (d.goal === undefined || d.goal === null || isGoal(d.goal));
export const settings = createStore<Settings>({
  key: 'dn:settings', version: 2, empty, check,
  migrations: { 1: (d) => ({ ...d, goal: null }) },
  legacy: { key: 'theme', convert: (raw) => ({ ...empty(), theme: raw === 'dark' || raw === 'light' ? raw : 'system' }) },
});

/** Always writes a resolved theme ("light" or "dark") so the stylesheet needs only two palettes. */
export function apply(s: Settings = settings.get()) {
  const el = document.documentElement;
  const dark = s.theme === 'dark' || (s.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  el.dataset.theme = dark ? 'dark' : 'light'; el.dataset.text = s.text; el.dataset.motion = s.motion;
}
export const setTheme = (theme: Settings['theme']) => { settings.update((s) => { s.theme = theme; }); apply(); };
export const goal = (): Goal | null => { const g = settings.get().goal; return isGoal(g) ? g : null; };
export const setGoal = (g: Goal | null) => settings.update((s) => { s.goal = g; });

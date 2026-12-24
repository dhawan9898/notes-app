// A small, strict persistence layer on top of localStorage. Every store keeps one JSON envelope {v, data}:
//  - versioned, with step-by-step migrations (and an optional importer for a legacy key)
//  - validated on read; unreadable or invalid data is copied whole under `<key>:corrupt` before the store starts empty
//  - data written by a newer version, or unreadable data that cannot be copied, is never written over ('locked')
//  - writes are debounced and flushed when the page is hidden; a failed write (full or blocked storage) keeps the data in memory,
//    says so through the return value and is reported once
//  - a change is always applied to what is in storage now, so another tab (or a page restored by Back) is not written over
// No DOM is touched except through `window` events, so the module runs unchanged under Node tests.
export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
export type StoreState = 'ok' | 'recovered' | 'memory-only' | 'locked';

export interface Store<T> {
  readonly key: string;
  get(): T;
  /** Mutates a draft in place and persists it. `defer` batches rapid changes (scroll position, reading time).
   *  Returns false when the change is only in memory (storage is full or blocked, or the key is locked). */
  update(fn: (draft: T) => void, opts?: { defer?: boolean }): boolean;
  /** Replaces the data. Returns false and changes nothing if the data is invalid or cannot be written. */
  replace(next: T): boolean;
  /** Empties the store. Returns false and changes nothing if the key is locked or cannot be written. */
  reset(): boolean;
  flush(): boolean;
  /** `deferred` marks a change from a batched update (reading position and time), which can come many times a second. */
  subscribe(fn: (deferred?: boolean) => void): () => void;
  /** 'ok', 'recovered' (unreadable data was set aside), 'memory-only' (the last write failed) or 'locked' (nothing is written). */
  readonly state: StoreState;
}

export interface StoreOptions<T> {
  key: string;
  version: number;
  empty: () => T;
  check: (data: unknown) => data is T;
  /** Data that fails `check` with its bad records left out, or null if nothing can be saved of it. The original is set aside first. */
  repair?: (data: unknown) => T | null;
  /** migrations[n] converts data written by version n into version n + 1. Adding an optional field needs no new version. */
  migrations?: Record<number, (data: any) => any>;
  /** reads data from an older storage key (any shape) and returns the current-version data, or null */
  legacy?: { key: string; convert: (raw: any) => unknown };
  debounceMs?: number;
}

const ls = (): Storage | null => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };
const emit = (name: string, detail?: unknown) => { try { window.dispatchEvent(new CustomEvent(name, { detail })); } catch { /* no window (tests) */ } };

/** Where copies of unreadable data are kept. A store is locked rather than overwriting its data when all are taken. */
export const rescueKeys = (key: string) => [`${key}:corrupt`, `${key}:corrupt:2`, `${key}:corrupt:3`];
/** The copies of unreadable data kept on this device, whole. */
export function rescued(keys: string[]): { key: string; raw: string }[] {
  const s = ls(), out: { key: string; raw: string }[] = [];
  if (!s) return out;
  for (const key of keys.flatMap(rescueKeys)) { try { const raw = s.getItem(key); if (raw !== null) out.push({ key, raw }); } catch { /* blocked */ } }
  return out;
}

export function createStore<T>(o: StoreOptions<T>): Store<T> {
  let cache: T | null = null, lastRaw: string | null = null, state: StoreState = 'ok', timer: ReturnType<typeof setTimeout> | undefined;
  let pending: ((draft: T) => void)[] = [];             // changes not yet written, re-applied if storage changes under us
  let lockedBy: 'newer' | 'unreadable' | null = null;
  const listeners = new Set<(deferred?: boolean) => void>();

  function migrate(v: number, data: unknown): unknown {
    let cur = data;
    for (let n = v; n < o.version; n++) { const step = o.migrations?.[n]; if (!step) return null; cur = step(cur); }
    return cur;
  }
  /** Keeps a whole copy of data that cannot be read. False if it could not be kept (then it must not be overwritten). */
  function setAside(raw: string): boolean {
    const s = ls();
    try { for (const k of rescueKeys(o.key)) { const old = s!.getItem(k); if (old === raw) return true; if (old === null) { s!.setItem(k, raw); return true; } } } catch { /* full or blocked */ }
    return false;
  }
  function lock(why: 'newer' | 'unreadable') {
    state = 'locked';
    if (lockedBy !== why) { lockedBy = why; setTimeout(() => emit('dn:storage-error', { key: o.key, locked: why }), 0); }
  }

  /** Uses what `repair` could save of invalid data, once the whole of it (`raw`) has been copied aside. Null if there is nothing. */
  function salvage(data: unknown, raw: string): T | null {
    const fixed = o.repair?.(data) ?? null;
    if (fixed === null || !o.check(fixed)) return null;
    if (!setAside(raw)) { lock('unreadable'); return fixed; }        // shown, but never written over the only copy
    state = 'ok';
    if (write(fixed)) state = 'recovered';
    setTimeout(() => emit('dn:storage-repaired', { key: o.key }), 0);
    return fixed;
  }

  function read(): T {
    const s = ls();
    lockedBy = state === 'locked' ? lockedBy : null;
    if (!s) return o.empty();
    let raw: string | null = null;
    try { raw = s.getItem(o.key); } catch { return o.empty(); }
    lastRaw = raw;
    if (raw !== null) {
      let newer: T | null = null;
      try {
        const env = JSON.parse(raw);
        if (env && typeof env === 'object' && Number.isInteger(env.v) && env.v >= 1) {
          if (env.v > o.version) { newer = o.check(env.data) ? env.data : o.repair?.(env.data) ?? o.empty(); }
          else {
            const data = migrate(env.v, env.data);
            if (data !== null && o.check(data)) { if (state === 'locked') state = 'ok'; return data; }
            const fixed = data === null ? null : salvage(data, raw);
            if (fixed !== null) return fixed;
          }
        }
      } catch { /* fall through */ }
      if (newer !== null) { lock('newer'); return newer; }          // readable as far as this version understands it
      if (setAside(raw)) state = 'recovered'; else lock('unreadable');
      return o.empty();
    }
    if (state === 'locked') state = 'ok';
    if (o.legacy) {
      try {
        const old = s.getItem(o.legacy.key);
        if (old) {
          let parsed: unknown = old; try { parsed = JSON.parse(old); } catch { /* a bare string such as "dark" */ }
          const data = o.legacy.convert(parsed);
          if (data !== null && data !== undefined) {
            if (o.check(data)) { write(data); return data; }
            const fixed = salvage(data, old);
            if (fixed !== null) return fixed;
          }
        }
      } catch { /* ignore a broken legacy value */ }
    }
    return o.empty();
  }

  function write(data: T): boolean {
    const s = ls();
    try {
      if (!s) throw new Error('no storage');
      const raw = JSON.stringify({ v: o.version, data });
      s.setItem(o.key, raw); lastRaw = raw;
      if (state === 'memory-only') state = 'ok';
      return true;
    } catch {
      if (state !== 'memory-only') emit('dn:storage-error', { key: o.key });
      state = 'memory-only'; return false;
    }
  }

  /** The cache, brought up to date with storage, with unwritten changes applied again. */
  function current(): T {
    let stale = cache === null;
    if (!stale) { try { const s = ls(); stale = !!s && s.getItem(o.key) !== lastRaw; } catch { /* blocked */ } }
    if (stale) { cache = read(); for (const fn of pending) fn(cache); }
    return cache!;
  }

  function persist(): boolean {
    clearTimeout(timer); timer = undefined;
    if (!pending.length) return state !== 'memory-only';
    const data = current();
    if (state === 'locked' || !write(data)) return false;
    pending = []; return true;
  }
  const notify = (deferred = false) => { listeners.forEach((f) => { try { f(deferred); } catch { /* a bad listener must not break the others */ } }); emit('dn:store', { key: o.key }); };
  const refresh = () => { if (cache === null) return; const before = cache; current(); if (cache !== before) notify(); };

  try {
    window.addEventListener('storage', (e: StorageEvent) => { if (e.key === o.key || e.key === null) refresh(); });
    window.addEventListener('pageshow', (e: PageTransitionEvent) => { if (e.persisted) refresh(); });
    window.addEventListener('pagehide', () => persist());
    document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });
  } catch { /* no window (tests) */ }

  return {
    key: o.key,
    get: () => cache ?? current(),
    update(fn, opts) {
      const d = current(); fn(d); pending.push(fn);
      let saved = state !== 'memory-only' && state !== 'locked';
      if (opts?.defer) { clearTimeout(timer); timer = setTimeout(persist, o.debounceMs ?? 500); } else saved = persist();
      notify(!!opts?.defer);
      return saved;
    },
    replace(next) {
      if (!o.check(next)) return false;
      current();
      if (state === 'locked' || !write(next)) return false;
      clearTimeout(timer); cache = next; pending = []; notify(); return true;
    },
    reset() {
      current();
      if (state === 'locked') return false;
      const next = o.empty();
      if (!write(next)) return false;
      clearTimeout(timer); cache = next; pending = []; notify(); return true;
    },
    flush: () => persist(),
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    get state() { return state; },
  };
}

export const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export const isNumMap = (v: unknown): v is Record<string, number> => isObj(v) && Object.values(v).every((x) => typeof x === 'number' && Number.isFinite(x));

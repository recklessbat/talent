import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';

export class Problem extends Error {
  status: number;
  constructor(status: number, says: string) { super(says); this.status = status; }
}
async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try { r = await fetch(path, init); } catch { throw new Problem(0, 'The server did not answer. Check your connection and try again.'); }
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Problem(r.status, body.says ?? 'The server did not answer. Try again in a moment.');
  return body as T;
}
export const send = <T,>(path: string, body?: unknown, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'POST') => call<T>(path, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });

/** Runs one action at a time and keeps its problem where the person can see it. */
export function useAct() {
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string>();
  const act = useCallback(async <T,>(work: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true); setTrouble(undefined);
    try { return await work(); } catch (e) { setTrouble(e instanceof Problem ? e.message : 'That did not work. Try again.'); return undefined; } finally { setBusy(false); }
  }, []);
  return { act, busy, trouble, clear: () => setTrouble(undefined) };
}

/**
 * Filters, sorts and pages live in the address, so a link brings back the same view.
 * Every change starts from the address as it is now, not as it was when the screen was drawn. Otherwise a search that lands a moment later wipes out a filter picked in between.
 */
export function useAddress() {
  const [q, setQ] = useSearchParams();
  const [text, setText] = useState(q.get('q') ?? '');
  const set = (next: Record<string, string | null>, replace = true) => {
    const n = new URLSearchParams(window.location.search);
    if (!('page' in next)) n.delete('page');
    for (const [k, v] of Object.entries(next)) v ? n.set(k, v) : n.delete(k);
    setQ(n, { replace });
  };
  useEffect(() => { const t = setTimeout(() => { if (text.trim() !== (new URLSearchParams(window.location.search).get('q') ?? '')) set({ q: text.trim() || null }); }, 220); return () => clearTimeout(t); }, [text]);
  return { q, set, text, setText };
}

export interface Loaded<T> { data: T | undefined; problem: Problem | undefined; reload: () => void; put: (next: T) => void }
export function useGet<T>(path: string): Loaded<T> {
  const [at, setAt] = useState<{ path: string; data?: T; problem?: Problem }>({ path });
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let gone = false;
    call<T>(path).then((data) => !gone && setAt({ path, data }), (problem) => !gone && setAt({ path, problem }));
    return () => { gone = true; };
  }, [path, tries]);
  const reload = useCallback(() => setTries((n) => n + 1), []);
  const put = useCallback((data: T) => setAt({ path, data }), [path]);
  // While a new page of the same thing loads, the old one stays on screen.
  const same = at.path.split('?')[0] === path.split('?')[0];
  return { data: same ? at.data : undefined, problem: at.path === path ? at.problem : undefined, reload, put };
}

/** Close enough to say when it opens again, instead of only that it is done. */
export const soon = (d: string | undefined, today: string) => d !== undefined && Date.parse(d) - Date.parse(today) < 45 * 864e5;
export function useTitle(title: string | undefined) { useEffect(() => { document.title = title ? `${title} · Talent` : 'Talent'; }, [title]); }
const D = (d: string) => new Date(d.length === 10 ? `${d}T00:00:00Z` : d);
export const longDate = (d: string) => D(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const shortDate = (d: string) => D(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
export const monthYear = (d: string) => D(d).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
export const COUNTRY: Record<string, string> = { US: 'United States', GB: 'United Kingdom', DE: 'Germany', FR: 'France', IN: 'India', SG: 'Singapore', JP: 'Japan', BR: 'Brazil', PL: 'Poland' };

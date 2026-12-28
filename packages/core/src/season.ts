import type { Role } from './types.ts';

/** A season is ordered phases with a gate between them. Everything here is configuration; the engine knows no process by name. */
export interface Gate {
  id: string;
  says: string;
  /** Who may sign. */
  signedBy: Role;
  /** Facts that must be true first, by name. */
  needs: string[];
}
export interface Phase {
  id: string;
  name: string;
  /** Month and day. */
  opens: string;
  due: string;
  /** Opens in the January after the season's year. */
  opensNextYear?: boolean;
  /** Runs into the January after the season's year. */
  untilNextYear?: boolean;
  roles: Role[];
  lens: string;
  /** Work may begin on its date while the phase before is still finishing. Its own gate still waits its turn. */
  mayOverlap?: boolean;
  /** Closes this phase. A phase without a gate ends on its date. */
  gate?: Gate;
}
export interface SeasonConfig {
  id: string;
  name: string;
  accent: string;
  owner: string;
  /** A campaign has no gates and never blocks anything. */
  kind: 'season' | 'campaign';
  phases: Phase[];
  atClose: string[];
  variants?: Record<string, { phases?: Record<string, Partial<Pick<Phase, 'opens' | 'due' | 'untilNextYear' | 'roles'>> & { gateSignedBy?: Role }>; off?: string[] }>;
}
export type PhaseStatus = 'waiting' | 'open' | 'done';
export interface SignOff { gate: string; by: number; at: string }
export interface SeasonState {
  status: 'scheduled' | 'open' | 'closed';
  phases: Record<string, PhaseStatus>;
  signed: SignOff[];
  sentBack: { to: string; by: number; at: string }[];
}
export type Facts4Gate = Record<string, boolean>;

export class SeasonError extends Error {}

/** The configuration as it applies in one country. */
export function forCountry(config: SeasonConfig, country: string | null): SeasonConfig {
  const v = country ? config.variants?.[country] : undefined;
  if (!v) return config;
  return {
    ...config,
    phases: config.phases.filter((p) => !v.off?.includes(p.id)).map((p) => {
      const { gateSignedBy, ...change } = v.phases?.[p.id] ?? {};
      return { ...p, ...change, ...(p.gate && gateSignedBy ? { gate: { ...p.gate, signedBy: gateSignedBy } } : {}) };
    }),
  };
}

/** A month and day that exists. 29 February does not, in most years. */
const isDay = (md: string) => { const d = new Date(`2001-${md}T00:00:00Z`); return /^\d\d-\d\d$/.test(md) && !Number.isNaN(d.getTime()) && d.toISOString().slice(5, 10) === md; };
export const day = (md: string, year: number, next = false) => `${next ? year + 1 : year}-${md}`;
export const opensOn = (p: Phase, year: number) => day(p.opens, year, p.opensNextYear);
export const dueOn = (p: Phase, year: number) => day(p.due, year, p.untilNextYear || p.opensNextYear);

export const start = (config: SeasonConfig): SeasonState => ({
  status: 'scheduled',
  phases: Object.fromEntries(config.phases.map((p) => [p.id, 'waiting'])),
  signed: [],
  sentBack: [],
});

const isSigned = (s: SeasonState, gate: Gate) => s.signed.some((x) => x.gate === gate.id);

/** Moves the season on as far as the date and the signed gates allow. Safe to run at any time, any number of times. */
export function advance(config: SeasonConfig, state: SeasonState, year: number, today: string): SeasonState {
  if (state.status === 'closed') return state;
  const phases = { ...state.phases };
  let priorDone = true;
  // Work that was sent back holds everything after it, whatever the calendar says, until it is finished again.
  let held = false;
  for (const p of config.phases) {
    const due = today >= opensOn(p, year);
    if (config.kind === 'campaign') {
      phases[p.id] = today > dueOn(p, year) ? 'done' : due ? 'open' : 'waiting';
      continue;
    }
    if (phases[p.id] === 'waiting' && due && !held && (priorDone || p.mayOverlap)) phases[p.id] = 'open';
    if (phases[p.id] === 'open' && !p.gate && priorDone && today > dueOn(p, year)) phases[p.id] = 'done';
    priorDone = priorDone && phases[p.id] === 'done';
    held ||= phases[p.id] !== 'done' && state.sentBack.some((b) => b.to === p.id);
  }
  const status = Object.values(phases).some((x) => x !== 'waiting') ? 'open' : 'scheduled';
  return { ...state, status, phases };
}

/** Why a gate cannot be signed yet, in words a person can act on. Empty means it can. */
export function blockers(config: SeasonConfig, state: SeasonState, gateId: string, facts: Facts4Gate): string[] {
  const i = config.phases.findIndex((p) => p.gate?.id === gateId);
  const phase = config.phases[i];
  if (!phase?.gate) return ['There is no such gate in this season'];
  const out: string[] = [];
  if (state.status === 'closed') out.push('The season is closed');
  if (isSigned(state, phase.gate)) out.push('Already signed');
  if (state.phases[phase.id] !== 'open') out.push(`${phase.name} is not open`);
  for (const before of config.phases.slice(0, i)) if (state.phases[before.id] !== 'done') out.push(`${before.name} has not finished`);
  for (const need of phase.gate.needs) if (!facts[need]) out.push(need);
  return out;
}

export function sign(config: SeasonConfig, state: SeasonState, year: number, act: { gate: string; by: number; roles: Role[]; at: string; facts: Facts4Gate }): SeasonState {
  const phase = config.phases.find((p) => p.gate?.id === act.gate);
  if (phase?.gate && !act.roles.includes(phase.gate.signedBy)) throw new SeasonError(`This gate is signed by ${phase.gate.signedBy}`);
  const why = blockers(config, state, act.gate, act.facts);
  if (why.length || !phase) throw new SeasonError(why.join('; '));
  const next = { ...state, phases: { ...state.phases, [phase.id]: 'done' as const }, signed: [...state.signed, { gate: act.gate, by: act.by, at: act.at }] };
  return advance(config, next, year, act.at.slice(0, 10));
}

/** One step back to any earlier phase. Everything signed from that point on has to be signed again. */
export function sendBack(config: SeasonConfig, state: SeasonState, act: { to: string; by: number; at: string }): SeasonState {
  if (state.status === 'closed') throw new SeasonError('The season is closed');
  const i = config.phases.findIndex((p) => p.id === act.to);
  if (i < 0) throw new SeasonError('There is no such phase in this season');
  if (state.phases[act.to] !== 'done') throw new SeasonError('Only a finished phase can be reopened');
  const undone = new Set(config.phases.slice(i).map((p) => p.gate?.id));
  const phases = { ...state.phases };
  config.phases.slice(i).forEach((p, n) => (phases[p.id] = n === 0 ? 'open' : 'waiting'));
  return { ...state, phases, signed: state.signed.filter((s) => !undone.has(s.gate)), sentBack: [...state.sentBack, { to: act.to, by: act.by, at: act.at }] };
}

/** Closing is deliberate: every phase finished, and the person says yes to exactly this season. */
export function close(config: SeasonConfig, state: SeasonState, confirm: string): { state: SeasonState; effects: string[] } {
  if (state.status === 'closed') throw new SeasonError('The season is already closed');
  if (confirm !== config.id) throw new SeasonError('Closing was not confirmed');
  const left = config.phases.filter((p) => state.phases[p.id] !== 'done').map((p) => p.name);
  if (config.kind === 'season' && left.length) throw new SeasonError(`Still to finish: ${left.join(', ')}`);
  return { state: { ...state, status: 'closed' }, effects: config.atClose };
}

export function checkSeason(config: SeasonConfig): string[] {
  const out: string[] = [];
  const ids = config.phases.map((p) => p.id);
  if (new Set(ids).size !== ids.length) out.push(`${config.id}: a phase id is used twice`);
  if (config.kind === 'campaign' && config.phases.some((p) => p.gate)) out.push(`${config.id}: a campaign cannot have gates`);
  // Check the dates people in each country will actually get, not only the usual ones.
  for (const country of [null, ...Object.keys(config.variants ?? {})]) {
    for (const p of forCountry(config, country).phases) {
      const where = country ? `${p.name} in ${country}` : p.name;
      if (!isDay(p.opens) || !isDay(p.due)) out.push(`${where} needs a real month and day, such as 03-15`);
      else if (dueOn(p, 2000) < opensOn(p, 2000)) out.push(`${where} is due before it opens`);
    }
  }
  for (const [country, v] of Object.entries(config.variants ?? {})) {
    for (const id of [...Object.keys(v.phases ?? {}), ...(v.off ?? [])]) if (!ids.includes(id)) out.push(`${config.id}/${country}: no phase called ${id}`);
    for (const p of config.phases) if (v.off?.includes(p.id) && p.gate) out.push(`${config.id}/${country}: ${p.id} has a gate, so it cannot be switched off`);
  }
  return out;
}

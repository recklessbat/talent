import { LEVELS, type Level } from '@talent/core';
import { CAST, STORY, type Cast } from './cast.ts';
import { BUSINESSES, FIRST, LAST, PLACES, type Business, type Place } from './words.ts';

/** The same seed always builds the same firm. */
export function random(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)]!;
  const chance = (p: number) => next() < p;
  const normal = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  return { next, int, pick, chance, normal };
}
export type Random = ReturnType<typeof random>;

export interface Unit { id: number; parent: number | null; name: string; kind: 'firm' | 'business' | 'group' | 'unit'; leaders: number[]; business: Business | null }
export interface Person {
  id: number; no: string; name: string; level: Level; job: string; family: string; place: Place; unit: Unit; business: Business;
  boss: Person | null; layer: number; hired: string; promoted: string | null; reports: Person[]; cast: Cast | null; what: number; how: number;
}
export interface Firm { people: Person[]; units: Unit[]; by: Map<string, Person>; coLed: Unit[] }

const PLACE_BAG = PLACES.flatMap((p) => Array<Place>(p.weight).fill(p));
const at = (city: string) => PLACES.find((p) => p.city === city)!;

export function buildFirm(size: number, r: Random): Firm {
  const people: Person[] = [];
  const units: Unit[] = [];
  const by = new Map<string, Person>();
  const taken = new Set(CAST.map((c) => c.name));
  const used = new Map<string, number>();
  const coLed: Unit[] = [];

  const unit = (parent: Unit | null, name: string, kind: Unit['kind'], business: Business | null): Unit => {
    const n = (used.get(name) ?? 0) + 1;
    used.set(name, n);
    const u: Unit = { id: units.length + 1, parent: parent?.id ?? null, name: n > 1 ? `${name} ${n}` : name, kind, leaders: [], business };
    units.push(u);
    return u;
  };
  const freshName = () => {
    for (;;) {
      const n = `${r.pick(FIRST)} ${r.pick(LAST)}`;
      if (!taken.has(n)) return n;
    }
  };
  const levelFor = (layer: number, leads: number, boss: Person | null): Level => {
    let want: Level;
    if (leads > 0) want = layer <= 3 ? 'Managing Director' : layer === 4 ? (leads > 60 || r.chance(0.5) ? 'Managing Director' : 'Executive Director') : layer <= 6 ? (r.chance(0.7) ? 'Executive Director' : 'Vice President') : 'Vice President';
    else { const x = r.next(); want = x < 0.4 ? 'Analyst' : x < 0.76 ? 'Associate' : x < 0.96 ? 'Vice President' : 'Executive Director'; }
    const cap = boss ? LEVELS.indexOf(boss.level) : 4;
    return LEVELS[Math.min(LEVELS.indexOf(want), cap)]!;
  };
  const person = (boss: Person | null, u: Unit, business: Business, leads: number, home: Place, with_: Partial<Person> = {}): Person => {
    const layer = boss ? boss.layer + 1 : 1;
    const level = with_.level ?? levelFor(layer, leads, boss);
    const [job, family] = r.pick(business.jobs);
    const span = [3, 6, 12, 17, 24][LEVELS.indexOf(level)]!;
    const year = 2026 - Math.min(span, Math.floor(r.next() * span + LEVELS.indexOf(level)));
    const id = people.length + 1;
    const p: Person = {
      id, no: `E${200000 + id}`, name: with_.name ?? freshName(), level, job, family, place: r.chance(0.76) ? home : r.pick(PLACE_BAG), unit: u, business, boss, layer,
      hired: `${year}-${String(r.int(1, year === 2026 ? 9 : 12)).padStart(2, '0')}-01`, promoted: null, reports: [], cast: null, what: r.normal(), how: r.normal(), ...with_,
    };
    people.push(p);
    by.set(p.no, p);
    boss?.reports.push(p);
    return p;
  };

  /** Puts `total` people beneath someone. Small teams report straight in; larger ones are split between managers. */
  const grow = (leader: Person, u: Unit, total: number, home: Place, opts: { directs?: number; deep?: boolean } = {}) => {
    if (total <= 0) return;
    const b = leader.business;
    const levelsLeft = 9 - leader.layer;
    let managers: number, own: number;
    if (opts.directs !== undefined) {
      managers = total <= opts.directs ? 0 : Math.max(1, Math.min(opts.directs - 1, Math.ceil((total - opts.directs) / 7)));
      own = opts.directs - managers;
    } else if (total <= 9 || levelsLeft <= 0) { managers = 0; own = total; }
    else {
      const deepest = Math.max(2, Math.round((total / 6) ** (1 / Math.max(1, levelsLeft))));
      managers = opts.deep ? deepest : Math.max(deepest, Math.min(8, Math.round(Math.sqrt(total / 7) + r.next())));
      own = Math.min(r.int(1, 3), total - managers);
    }
    for (let i = 0; i < own; i++) person(leader, u, b, 0, home);
    let left = total - own - managers;
    const weights = Array.from({ length: managers }, () => 0.6 + r.next());
    const sum = weights.reduce((a, x) => a + x, 0);
    weights.forEach((w, i) => {
      const share = i === managers - 1 ? left : Math.min(left, Math.round(((total - own - managers) * w) / sum));
      left -= share;
      const place = r.chance(0.6) ? home : r.pick(PLACE_BAG);
      const large = share >= 40;
      const mine = large ? unit(u, r.pick(b.units), leader.layer <= 2 ? 'group' : 'unit', b) : u;
      const m = person(leader, mine, b, share, place, { place });
      if (large) mine.leaders.push(m.id);
      grow(m, mine, share, place, { deep: opts.deep ?? false });
    });
  };

  // ---------- The top ----------
  const firm = unit(null, 'The firm', 'firm', null);
  const corporate = BUSINESSES.at(-1)!;
  const ny = at('New York');
  const ceo = person(null, firm, corporate, size, ny, { no: STORY.ceo, name: 'Eleanor Whitfield', level: 'Managing Director', place: ny, hired: '1996-05-01', job: 'Chief executive', family: 'Leadership' });
  firm.leaders.push(ceo.id);

  const castUnder = 243; // Priya's peers excluded: Priya, David and his 240, plus Grace's desk elsewhere
  const pool = size - 1;
  for (const b of BUSINESSES) {
    const u = unit(firm, b.name, 'business', b);
    let n = Math.round((pool * b.share) / 100) - 1;
    if (b === corporate) n = size - people.length - 1;
    const place = r.pick([ny, at('London'), at('Dallas')]);
    const head = person(ceo, u, b, n, place, { place });
    u.leaders.push(head.id);
    if (b.name === 'Technology') {
      const g = unit(u, 'Client Technology', 'group', b);
      const priya = person(head, g, b, castUnder - 1, ny, { no: STORY.priya, name: 'Priya Raman', level: 'Managing Director', place: ny, hired: '2003-09-01', job: 'Engineering management', family: 'Engineering' });
      g.leaders.push(priya.id);
      story(priya, g, b);
      n -= castUnder;
    }
    if (b.name === 'Asset management' || b.short === 'Retail') {
      // Two people lead this unit together. Each has their own reporting line inside it.
      const half = Math.floor((n - 1) / 2);
      const place2 = r.pick(PLACE_BAG);
      const second = person(ceo, u, b, half, place2, { place: place2, level: 'Managing Director' });
      u.leaders.push(second.id);
      coLed.push(u);
      grow(second, u, half, place2, { deep: b.deep ?? false });
      n -= half + 1;
    }
    if (b === corporate) {
      // HR partners, an administrator and an auditor. They sit in the same firm as everyone they serve.
      const hrUnit = unit(u, 'HR for the businesses', 'group', b);
      const hrHead = person(head, hrUnit, b, 14, ny, { place: ny, level: 'Managing Director', job: 'HR leadership', family: 'HR' });
      hrUnit.leaders.push(hrHead.id);
      const desk = (no: string | undefined, name: string | undefined, city: string, job = 'HR partner') => person(hrHead, hrUnit, b, 0, at(city), { ...(no ? { no } : {}), ...(name ? { name } : {}), level: 'Vice President', place: at(city), job, family: 'HR', hired: '2015-03-01' });
      desk(STORY.grace, 'Grace Lin', 'New York'); desk(STORY.anika, 'Anika Rao', 'Bengaluru'); desk(STORY.admin, 'Jonah Weiss', 'New York', 'HR systems'); desk(STORY.auditor, 'Sofia Marin', 'London', 'Audit');
      for (const x of BUSINESSES) desk(undefined, undefined, x.short === 'Technology' ? 'New York' : 'London');
      n -= 13;
    }
    grow(head, u, n, place, { deep: b.deep ?? false });
  }

  /** David and the 240 people in the prototype. */
  function story(priya: Person, g: Unit, b: Business) {
    const wt = unit(g, 'Wealth Technology', 'unit', b);
    const david = person(priya, wt, b, 240, ny, { no: STORY.david, name: 'David Okafor', level: 'Managing Director', place: ny, hired: '2006-02-01', job: 'Engineering management', family: 'Engineering' });
    wt.leaders.push(david.id);
    const made = new Map<string, Person>([['David Okafor', david]]);
    const units = new Map<string, Unit>();
    const inside: Record<string, string> = { Security: 'Core Engineering', 'Data Services': 'Core Engineering', Reliability: 'Core Engineering', 'Portfolio Tools': 'Client Platforms' };
    const unitOf = (name: string): Unit => {
      let u = units.get(name);
      if (!u) units.set(name, (u = unit(inside[name] ? unitOf(inside[name]) : wt, name, 'unit', b)));
      return u;
    };
    const order = [...CAST].sort((x, y) => Number(x.manager !== 'David Okafor') - Number(y.manager !== 'David Okafor'));
    for (const c of order) {
      const p = person(made.get(c.manager)!, unitOf(c.unit), b, 0, at(c.city), { no: c.no, name: c.name, level: c.level as Level, place: at(c.city), hired: c.hired, promoted: c.promoted, job: c.job, family: 'Engineering', cast: c });
      made.set(c.name, p);
    }
    const lead = (name: string, u: string) => unitOf(u).leaders.push(made.get(name)!.id);
    lead('Helen Marsh', 'Core Engineering'); lead('Ines Duarte', 'Client Platforms'); lead('Omar Haddad', 'Client Onboarding'); lead('Claire Beaumont', 'Security');
    // Direct reports and total organization, exactly as the prototype shows them.
    const fill = (name: string, directs: number, total: number) => {
      const m = made.get(name)!;
      const under = (p: Person): number => p.reports.reduce((n, x) => n + 1 + under(x), 0);
      grow(m, m.unit, total - under(m), m.place, { directs: directs - m.reports.length });
    };
    fill('Ravi Menon', 7, 19); fill('Kofi Mensah', 5, 14); fill('Helen Marsh', 11, 84); fill('Ines Duarte', 9, 62); fill('Omar Haddad', 8, 54); fill('Claire Beaumont', 6, 32);
  }
  return { people, units, by, coLed };
}

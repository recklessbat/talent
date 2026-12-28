import pg from 'pg';
import { LEVELS, type RatingValue, type SeasonConfig, advance, sign, start } from '@talent/core';
import { loadConfig } from '../migrate.ts';
import { CAST_GOALS, STORY } from './cast.ts';
import { buildFirm, random, type Person } from './firm.ts';
import { CHECKS, FIRM_GOALS, GROW, HR_NOTES, NOTES, ORG_GOALS, OWN_GOALS, PLACES, PRAISE, REVIEW } from './words.ts';

export const YEARS = [2023, 2024, 2025, 2026] as const;
const NOW = 2026;
/** The day the made-up firm lives on. Ratings, promotions and reviews are all open. */
export const TODAY = '2026-12-14';
const OF = { S: 'Standout', A: 'Achiever', N: 'Needs Improvement' } as const;
const QUESTIONS = [
  ['Direction', 'My manager makes clear what matters most in my work.'], ['Coaching', 'My manager gives me feedback that helps me improve.'], ['Delegation', 'My manager trusts me to make decisions about my work.'],
  ['Listening', 'I can disagree openly with my manager.'], ['Leading change', 'My manager helps our team work well through change.'],
] as const;

/** Sends rows in batches, one array per column. Fast enough for the full firm without another library. */
function loader(c: pg.Client) {
  const tables = new Map<string, { sql: string; cols: unknown[][]; n: number; total: number }>();
  const flush = async (t: { sql: string; cols: unknown[][]; n: number }) => {
    if (!t.n) return;
    await c.query(t.sql, t.cols);
    t.cols = t.cols.map(() => []);
    t.n = 0;
  };
  return {
    table(name: string, columns: Record<string, string>) {
      const names = Object.keys(columns);
      const t = {
        sql: `insert into ${name} (${names.join(', ')}) select ${names.map((n) => (columns[n]!.endsWith('[]') || columns[n] === 'daterange' ? `${n}::${columns[n]}` : n)).join(', ')} from unnest(${names.map((n, i) => `$${i + 1}::${columns[n]!.endsWith('[]') || columns[n] === 'daterange' ? 'text' : columns[n]}[]`).join(', ')}) as t(${names.join(', ')})`,
        cols: names.map(() => [] as unknown[]), n: 0, total: 0,
      };
      tables.set(name, t);
      return async (...row: unknown[]) => {
        row.forEach((v, i) => t.cols[i]!.push(v ?? null));
        t.n++; t.total++;
        // Tables are declared parents first, so sending them in that order keeps every reference valid.
        if (t.n >= 5000) for (const x of tables.values()) await flush(x);
      };
    },
    async finish(...names: string[]) { for (const n of names.length ? names : tables.keys()) await flush(tables.get(n)!); },
    counts: () => Object.fromEntries([...tables].map(([k, v]) => [k, v.total])),
  };
}

export async function seed(ownerUrl: string, { people: size = 5000, seed: seedNumber = 7 } = {}): Promise<Record<string, number>> {
  const r = random(seedNumber);
  const firm = buildFirm(size, r);
  const c = new pg.Client({ connectionString: ownerUrl });
  await c.connect();
  try {
    await c.query('begin');
    await c.query("set local app.loading = 'yes'; set local synchronous_commit = off");
    await loadConfig(c);
    const terms = new Map<string, number>((await c.query('select id, label from list_term')).rows.map((x) => [x.label, x.id]));
    const db = loader(c);
    const id = (no: string) => firm.by.get(no)!.id;

    // ---------- The firm ----------
    const orgUnit = db.table('org_unit', { id: 'int', parent_id: 'int', name: 'text', kind: 'text' });
    for (const u of firm.units) await orgUnit(u.id, u.parent, u.name, u.kind);
    const person = db.table('person', { id: 'int', employee_no: 'text', name: 'text', email: 'text', hired_on: 'date' });
    for (const p of firm.people) await person(p.id, p.no, p.name, `${p.name.normalize('NFD').replace(/[^A-Za-z ]/g, '').toLowerCase().replace(/ /g, '.')}.${p.id}@example.com`, p.hired);
    await db.finish('org_unit', 'person');

    const assignment = db.table('assignment', { person_id: 'int', during: 'daterange', event: 'text', job: 'text', job_family: 'text', level: 'text', unit_id: 'int', city: 'text', country: 'text', manager_id: 'int' });
    const olderManagers = new Map(firm.units.filter((u) => u.kind === 'business').map((u) => [u.business!.name, firm.people.filter((p) => p.business.name === u.business!.name && p.reports.length && p.hired < '2012')]));
    const ceo = firm.people[0]!;
    for (const p of firm.people) {
      const top = LEVELS.indexOf(p.level);
      const from = Number(p.hired.slice(0, 4));
      // The way up: one level every few years, ending at today's level.
      type Stretch = { on: string; event: string; level: string; place: typeof p.place; manager: number | null; rank: number };
      const events: Stretch[] = [];
      const steps = Math.min(top, Math.max(0, Math.floor((NOW - from) / 4)));
      const lastPromo = p.promoted ? Number(p.promoted.slice(0, 4)) : NOW - r.int(0, 3);
      const promos: number[] = [];
      for (let i = 0; i < steps; i++) { const y = lastPromo - i * r.int(3, 5); if (y > from) promos.unshift(y); }
      if (!p.promoted && p.cast) promos.length = 0;
      let level = top - promos.length;
      const place0 = !p.cast && r.chance(0.12) ? r.pick(PLACES) : p.place;
      events.push({ on: p.hired, event: 'hire', level: LEVELS[level]!, place: place0, manager: null, rank: 0 });
      for (const y of promos) events.push({ on: `${y}-01-01`, event: 'promotion', level: LEVELS[++level]!, place: p.place, manager: null, rank: 1 });
      const change = `${r.int(Math.max(from + 1, 2021), Math.max(from + 1, NOW - 1))}-${r.pick(['04', '07', '10'])}-01`;
      if (place0 !== p.place && change > p.hired && change < '2026-12-01') events.push({ on: change, event: 'move', level: '', place: p.place, manager: null, rank: 2 });
      // Today's manager starts once both of them are at the firm.
      const boss = p.boss;
      let since = p.hired;
      if (boss) {
        if (boss.hired > since) since = boss.hired;
        if (!p.cast && r.chance(0.35) && `${NOW - 1}-01-01` > since) since = `${r.int(Math.max(Number(since.slice(0, 4)) + 1, 2022), NOW)}-02-01`;
        if (since > p.hired) events.push({ on: since, event: 'new manager', level: '', place: p.place, manager: boss.id, rank: 3 });
      }
      events.sort((a, b) => a.on.localeCompare(b.on) || a.rank - b.rank);
      const earlier = since > p.hired ? (olderManagers.get(p.business.name)?.filter((m) => m.hired <= p.hired && m.id !== p.id && m.id !== boss?.id) ?? []) : [];
      const before = earlier.length ? r.pick(earlier) : ceo;
      let lvl = events[0]!.level;
      let place = place0;
      const rows = events.filter((e, i) => events.findIndex((x) => x.on === e.on) === i);
      for (const [i, e] of rows.entries()) {
        for (const same of events.filter((x) => x.on === e.on)) { if (same.level) lvl = same.level; if (same.event === 'move' || same.event !== 'hire') place = same.event === 'move' ? p.place : place; }
        if (i === rows.length - 1) { lvl = p.level; place = p.place; }
        const next = rows[i + 1]?.on;
        await assignment(p.id, `[${e.on},${next ?? ''})`, e.event, p.job, p.family, lvl, p.unit.id, place.city, place.country, boss ? (e.on >= since ? boss.id : before.id) : null);
      }
    }
    const unitLeader = db.table('unit_leader', { unit_id: 'int', person_id: 'int', during: 'daterange' });
    for (const u of firm.units) for (const l of u.leaders) await unitLeader(u.id, l, `[${firm.people[l - 1]!.hired},)`);

    // ---------- Who looks after whom ----------
    const grant = db.table('role_grant', { person_id: 'int', role: 'text' });
    const covers = db.table('hr_coverage', { hr_id: 'int', unit_id: 'int', country: 'text' });
    const unitNamed = (n: string) => firm.units.find((u) => u.name === n)!.id;
    const partners = firm.people.filter((p) => p.job === 'HR partner' && p.unit.name === 'HR for the businesses');
    for (const p of partners) await grant(p.id, 'hr');
    await grant(id(STORY.admin), 'admin');
    await grant(id(STORY.auditor), 'auditor');
    for (const p of firm.people) if (p.layer <= 2) await grant(p.id, 'committee');
    await covers(id(STORY.grace), unitNamed('Wealth Technology'), null);
    await covers(id(STORY.anika), unitNamed('Technology'), 'IN');
    const rest = partners.filter((p) => p.no !== STORY.grace && p.no !== STORY.anika);
    const businesses = firm.units.filter((u) => u.kind === 'business');
    for (const [i, b] of businesses.entries()) await covers(rest[i % rest.length]!.id, b.id, null);

    // ---------- Goals people inherit ----------
    const objective = db.table('objective', { id: 'int', unit_id: 'int', year: 'int', text: 'text', category: 'text', parent_id: 'int', set_by: 'int' });
    let oid = 0;
    const inherited = new Map<string, { id: number; text: string; category: string; source: string }[]>();
    for (const year of YEARS) {
      const top = [];
      for (const [text, category] of FIRM_GOALS) { await objective(++oid, 1, year, text, category, null, ceo.id); top.push({ id: oid, text, category, source: 'firm' }); }
      for (const b of businesses) {
        const mine = [];
        for (const [text, category] of [...ORG_GOALS].sort(() => r.next() - 0.5).slice(0, 3)) { const parent = r.chance(0.5) ? r.pick(top).id : null; await objective(++oid, b.id, year, text, category, parent, b.leaders[0]!); mine.push({ id: oid, text, category, source: 'organization' }); }
        inherited.set(`${year}/${b.business!.name}`, [...top, ...mine]);
      }
    }
    // Next year's goals have started to come down from the top.
    for (const [text, category] of FIRM_GOALS.slice(0, 3)) await objective(++oid, 1, NOW + 1, text, category, null, ceo.id);
    const tech = businesses.find((b) => b.business!.name === 'Technology')!;
    await objective(++oid, tech.id, NOW + 1, 'Move the last three systems off the old platform', 'Technical', null, tech.leaders[0]!);
    await objective(++oid, unitNamed('Client Technology'), NOW + 1, 'Bring client onboarding under four days in every country', 'Stakeholder and client', null, id(STORY.priya));
    await db.finish('assignment', 'unit_leader', 'role_grant', 'hr_coverage', 'objective');

    // ---------- Four years for everyone ----------
    const goal = db.table('goal', { id: 'bigint', person_id: 'int', year: 'int', text: 'text', category: 'text', source: 'text', objective_id: 'int', status: 'text' });
    const partner = db.table('goal_partner', { goal_id: 'bigint', person_id: 'int', client: 'text' });
    const checkIn = db.table('check_in', { goal_id: 'bigint', author_id: 'int', on_date: 'date', text: 'text' });
    const feedback = db.table('feedback', { id: 'bigint', giver_id: 'int', subject_id: 'int', relationship: 'text', given_on: 'date', text: 'text', visibility: 'text' });
    const feedbackTerm = db.table('feedback_term', { feedback_id: 'bigint', term_id: 'int', kind: 'text' });
    const rating = db.table('rating', { person_id: 'int', year: 'int', round: 'text', what: 'text', how: 'text', rater_id: 'int', state: 'text', released_on: 'date' });
    const review = db.table('review', { person_id: 'int', year: 'int', kind: 'text', author_id: 'int', what_text: 'text', how_text: 'text', what_draft: 'text', how_draft: 'text', submitted_on: 'date', released_on: 'date' });
    const pay = db.table('pay', { person_id: 'int', year: 'int', base: 'int', bonus: 'int', currency: 'text' });
    const leave = db.table('leave_period', { person_id: 'int', during: 'daterange' });
    const note = db.table('note', { subject_id: 'int', author_id: 'int', author_role: 'text', written_on: 'date', workflow: 'text', goal_id: 'bigint', text: 'text', shared_with: 'int[]' });
    const thread = db.table('thread', { id: 'bigint', person_id: 'int', term_id: 'int', opened_year: 'int', closed_year: 'int', reopened_year: 'int', status: 'text' });
    const evidence = db.table('evidence', { person_id: 'int', pinned_by: 'int', pinned_on: 'date', source: 'text', source_ref: 'text', excerpt: 'text', goal_id: 'bigint' });

    let gid = 0, fid = 0, tid = 0;
    const praise = Object.entries(PRAISE), grow = Object.entries(GROW);
    const dayIn = (y: number, from: number, to: number) => `${y}-${String(r.int(from, to)).padStart(2, '0')}-${String(r.int(1, 28)).padStart(2, '0')}`;
    const rate = (trait: number): RatingValue => { const z = 0.75 * trait + 0.66 * r.normal(); return z > 1.036 ? 'Standout' : z < -1.645 ? 'Needs Improvement' : 'Achiever'; };
    const give = async (giver: number, subject: number, on: string, text: string, term: string, kind: 'strength' | 'development', visibility?: string, relationship?: string) => {
      await feedback(++fid, giver, subject, relationship ?? r.pick(['colleague', 'colleague', 'partner', 'client team']), on, text, visibility ?? (r.chance(0.7) ? 'both' : r.chance(0.5) ? 'employee' : 'manager'));
      await feedbackTerm(fid, terms.get(term)!, kind);
      return fid;
    };

    for (const p of firm.people) {
      const boss = p.boss;
      const from = Number(p.hired.slice(0, 4)) + (p.hired.slice(5) > '09-30' ? 1 : 0);
      const cast = p.cast;
      const known = cast ? cast.what.length : 0;
      const years = cast ? Array.from({ length: known }, (_, i) => NOW - known + 1 + i) : YEARS.filter((y) => y >= from);
      const near = () => { const team = (boss?.reports ?? p.reports).filter((x) => x.id !== p.id); return team.length && r.chance(0.55) ? r.pick(team).id : (() => { for (;;) { const x = r.pick(firm.people); if (x.id !== p.id) return x.id; } })(); };
      const focus = r.pick(grow)[0];

      for (const year of years) {
        const old = year < NOW;
        const i = year - (NOW - known + 1);
        const what = cast ? OF[cast.what[i] as 'S'] : rate(p.what);
        const how = cast ? OF[cast.how[i] as 'S'] : rate(p.how);
        if (boss) {
          const mid = cast && !old ? [OF[cast.mid[0] as 'S'], OF[cast.mid[1] as 'S']] : [r.chance(0.86) ? what : 'Achiever', r.chance(0.86) ? how : 'Achiever'];
          if (year >= 2023) await rating(p.id, year, 'mid', mid[0], mid[1], boss.id, old ? 'locked' : 'closed', old ? `${year + 1}-02-10` : null);
          await rating(p.id, year, 'final', what, how, boss.id, old ? 'locked' : 'open', old ? `${year + 1}-02-10` : null);
        }
        const scale = [70, 105, 165, 260, 420][LEVELS.indexOf(p.level)]! * 1000 * p.place.rate;
        const base = Math.round((scale * (1 - 0.045 * (NOW - year)) * (0.94 + 0.12 * ((p.id * 37) % 100) / 100)) / 1000) * 1000;
        const bonus = [0.08, 0.14, 0.26, 0.42, 0.8][LEVELS.indexOf(p.level)]! * (what === 'Standout' ? 1.35 : what === 'Achiever' ? 1 : 0.35);
        if (old) await pay(p.id, year, base, Math.round((base * bonus) / 1000) * 1000, p.place.currency);
        if (!YEARS.includes(year as 2026)) continue;

        // Goals and check-ins
        const story = !old && cast ? CAST_GOALS[p.no] : undefined;
        const goals: { id: number; status: string }[] = [];
        if (story) {
          for (const [text, source, status, said, who] of story) {
            const src = { f: 'firm', o: 'organization', m: 'manager', s: 'self' }[source]!;
            await goal(++gid, p.id, year, text, src === 'self' ? 'Leadership' : 'Technical', src, null, status);
            goals.push({ id: gid, status });
            await checkIn(gid, who === p.name.split(' ')[0] ? p.id : boss!.id, said.includes('September') ? `${year}-08-${String(dayIn(year, 9, 11).slice(8)).padStart(2, '0')}` : dayIn(year, 9, 11), said);
          }
        } else {
          const from_ = [...(inherited.get(`${year}/${p.business.name}`) ?? [])].sort(() => r.next() - 0.5).slice(0, r.int(1, 2));
          const own = [...OWN_GOALS].sort(() => r.next() - 0.5).slice(0, r.int(1, 3)).map(([text, category]) => ({ id: null, text, category, source: r.chance(0.5) ? 'self' : 'manager' }));
          for (const g of [...from_, ...own]) {
            const x = r.next() + 0.1 * p.what;
            const status = old ? (x > 0.2 ? 'Met' : x > 0.1 ? 'Moved' : 'Not met') : x > 0.55 ? 'Met' : x > 0.15 ? 'On track' : 'Behind';
            await goal(++gid, p.id, year, g.text, g.category, boss ? g.source : 'self', g.id, status);
            goals.push({ id: gid, status });
            if (r.chance(0.25)) await partner(gid, near(), null);
            const n = r.int(0, 2);
            for (let k = 0; k < n; k++) await checkIn(gid, boss && r.chance(0.35) ? boss.id : p.id, dayIn(year, 3 + k * 4, 6 + k * 4), r.pick(k === n - 1 ? CHECKS[status] : CHECKS['On track']));
          }
        }
        if (goals.length && r.chance(0.12)) await evidence(p.id, p.id, dayIn(year, 5, 11), r.pick(['email', 'message', 'document']), `synthetic:${gid}`, 'Thank you. This made a real difference to our client.', r.pick(goals).id);

        // Feedback
        const thin = p.no === STORY.arjun && !old;
        const strong = p.no === STORY.lena && !old;
        const count = thin ? 1 : strong ? 6 : r.int(0, 4);
        for (let k = 0; k < count; k++) {
          const good = strong || (!thin && r.next() < 0.68 + 0.08 * (p.what + p.how) / 2);
          const [term, lines] = good ? r.pick(praise) : r.chance(0.5) ? [focus, GROW[focus]!] : r.pick(grow);
          await give(near(), p.id, dayIn(year, 2, 11), r.pick(lines), term, good ? 'strength' : 'development', strong ? 'both' : undefined);
        }

        // Notes
        if (boss && r.chance(0.32)) await note(p.id, boss.id, 'manager', dayIn(year, 2, 11), r.pick(['Goals', 'E360', 'Check-in']), goals.length && r.chance(0.5) ? r.pick(goals).id : null, r.pick(NOTES), boss.boss && r.chance(0.12) && boss.boss.id !== p.id ? `{${boss.boss.id}}` : '{}');

        // Reviews
        if (boss) {
          const sent = old || p.place.country === 'DE' || (p.no !== STORY.amanda && r.chance(0.8)) ? `${year}-12-${String(r.int(2, 11)).padStart(2, '0')}` : null;
          if (old || sent) await review(p.id, year, 'self', p.id, r.pick(REVIEW.self), 'I asked for feedback early this year, and I acted on most of it.', 'written', 'written', sent, null);
          const early = cast && boss.no === STORY.david ? ([STORY.helen, STORY.omar, STORY.lena] as string[]).includes(p.no) : r.chance(0.2);
          if (old || early) await review(p.id, year, 'manager', boss.id, REVIEW.what[what], REVIEW.how[how], 'written', 'written', old ? `${year + 1}-01-12` : TODAY, old ? `${year + 1}-02-10` : null);
        }
      }
      // Focus areas that follow a person across years
      if (!cast && r.chance(0.45) && years.length > 1) {
        const opened = r.pick(years.slice(0, -1));
        const x = r.next();
        const closed = x < 0.55 ? Math.min(NOW, opened + r.int(1, 2)) : null;
        const reopened = closed && closed < NOW && r.chance(0.15) ? closed + 1 : null;
        await thread(++tid, p.id, terms.get(focus)!, opened, closed, reopened, reopened ? 'reopened' : closed ? 'closed' : 'open');
      }
      if (r.chance(0.035) && from < NOW) { const y = r.int(Math.max(from + 1, 2023), NOW); await leave(p.id, `[${y}-03-01,${y}-0${r.int(5, 9)}-01)`); }
    }

    // ---------- The cases we can demo ----------
    const T = (l: string) => terms.get(l)!;
    await thread(++tid, id(STORY.amanda), T('Influence'), 2025, 2026, null, 'closed');
    await thread(++tid, id(STORY.amanda), T('Speaking up'), 2025, 2026, null, 'closed');
    await thread(++tid, id(STORY.stephen), T('Delegation'), 2025, null, null, 'open');
    await thread(++tid, id(STORY.ines), T('Coaching'), 2023, 2024, 2026, 'reopened');
    await give(id(STORY.helen), id(STORY.amanda), '2026-05-14', 'Raised the data risk in the first meeting, in front of people far more senior. It changed the plan.', 'Speaking up', 'strength', 'both', 'partner');
    await give(id(STORY.ines), id(STORY.amanda), '2026-09-22', 'Two teams wanted different things. She found the version both could live with, and they thanked her for it.', 'Influence', 'strength', 'both', 'partner');
    await give(id(STORY.kofi), id(STORY.amanda), '2026-10-08', 'Our client asked for her by name.', 'Client focus', 'strength', 'both', 'client team');
    await give(id(STORY.mei), id(STORY.stephen), '2026-10-02', 'Still holds on to releases the team could run.', 'Delegation', 'development', 'manager', 'colleague');
    await give(id(STORY.kofi), id(STORY.ines), '2026-08-19', 'I would welcome more regular time together. It has slipped since spring.', 'Coaching', 'development', 'manager', 'colleague');
    const david = id(STORY.david), grace = id(STORY.grace), priya = id(STORY.priya);
    await note(id(STORY.amanda), david, 'manager', '2026-10-14', 'Goals', null, 'Ready to lead a team. Talk to Priya about the spring opening.', '{}');
    await note(id(STORY.amanda), priya, 'leader', '2026-09-30', 'E360', null, 'Impressed by how she ran the client session.', `{${david}}`);
    await note(id(STORY.stephen), david, 'manager', '2026-10-16', 'Goals', null, 'Agreed he hands over the second service by February.', '{}');
    await note(id(STORY.ines), david, 'manager', '2026-10-28', 'E360', null, 'Ask how the coaching time is going.', '{}');
    await note(id(STORY.kofi), grace, 'hr', '2026-11-20', 'Eligibility', null, HR_NOTES[0], '{}');
    await note(id(STORY.amanda), grace, 'hr', '2026-11-18', 'E360', null, HR_NOTES[1], '{}');

    const request = db.table('feedback_request', { asked_by: 'int', about_id: 'int', to_id: 'int', prompt: 'text', on_date: 'date' });
    await request(id(STORY.amanda), id(STORY.amanda), david, 'How did the client session in September go from where you sat?', '2026-12-09');
    await request(david, id(STORY.claire), id(STORY.helen), 'Anything on how the security reviews landed with your teams.', '2026-12-10');
    await request(david, id(STORY.arjun), id(STORY.ravi), 'What should I know about his year?', '2026-12-10');
    await request(id(STORY.mei), id(STORY.mei), id(STORY.amanda), 'One thing I could do differently when we launch together.', '2026-12-08');

    // ---------- Upward feedback ----------
    for (const [i, [area, says]] of QUESTIONS.entries()) await c.query('insert into upward_question values ($1, 1, $2, $3, 2024, null)', [i + 1, area, says]);
    await c.query("insert into upward_campaign values (2024, '2024-10-31'), (2025, '2025-10-31'), (2026, '2026-10-31')");
    await db.finish();
    const receipt = db.table('upward_receipt', { responder_id: 'int', manager_id: 'int', year: 'int' });
    const response = db.table('upward_response', { id: 'uuid', manager_id: 'int', year: 'int' });
    const answer = db.table('upward_answer', { response_id: 'uuid', question_id: 'int', score: 'int' });
    const upTerm = db.table('upward_term', { response_id: 'uuid', term_id: 'int', kind: 'text' });
    const uuid = () => { const h = () => Math.floor(r.next() * 0x10000).toString(16).padStart(4, '0'); return `${h()}${h()}-${h()}-4${h().slice(1)}-8${h().slice(1)}-${h()}${h()}${h()}`; };
    const goodAt = ['Direction', 'Coaching', 'Developing people', 'Building teams'], couldGrow = ['Delegation', 'Leading change', 'Coaching'];
    for (const m of firm.people) {
      if (!m.reports.length) continue;
      const lean = 3.9 + 0.45 * m.how, s1 = r.pick(goodAt), d1 = r.pick(couldGrow);
      for (const year of [2024, 2025, 2026]) for (const who of m.reports) {
        if (who.hired.slice(0, 4) > String(year) || !r.chance(0.78)) continue;
        await receipt(who.id, m.id, year);
        const rid = uuid();
        await response(rid, m.id, year);
        for (let q = 1; q <= 5; q++) await answer(rid, q, r.chance(0.06) ? null : Math.max(1, Math.min(5, Math.round(lean + 0.7 * r.normal()))));
        if (r.chance(0.6)) await upTerm(rid, T(s1), 'strength');
        if (r.chance(0.5)) await upTerm(rid, T(d1), 'development');
      }
    }
    await db.finish('upward_response'); await db.finish();
    await c.query('select app.rebuild()');

    // ---------- Promotion, succession ----------
    const kase = db.table('promotion_case', { id: 'int', person_id: 'int', radar_year: 'int', next_level: 'text', nominated_by: 'int', outcome: 'text' });
    const form = db.table('promotion_form', { case_id: 'int', why: 'text', next_scope: 'text', status: 'text' });
    const sponsor = db.table('sponsorship', { case_id: 'int', sponsor_id: 'int', relationship: 'text', answer: 'text' });
    const eligible = db.table('eligibility', { case_id: 'int', eligible: 'bool', set_by: 'int' });
    const reason = db.table('eligibility_reason', { case_id: 'int', reason: 'text' });
    const decision = db.table('case_decision', { case_id: 'int', unit_id: 'int', leader_id: 'int', decision: 'text', signed_on: 'date' });
    const senior = LEVELS.map((_, i) => firm.people.filter((p) => LEVELS.indexOf(p.level) >= i && p.layer <= 7));
    const hrFor = (p: Person) => rest[businesses.findIndex((b) => b.business!.name === p.business.name) % rest.length]!.id;
    let kid = 0;
    const above = (p: Person) => { const out: number[] = []; for (let b = p.boss; b; b = b.boss) out.push(b.id); return out; };
    const slate: { id: number; p: Person }[] = [];
    const nominate = async (p: Person, year: number, outcome: string, confirmed: number, status = outcome === 'taken off' ? 'draft' : 'complete', checked = true) => {
      const rank = LEVELS.indexOf(p.level);
      await kase(++kid, p.id, year, LEVELS[rank + 1], p.boss!.id, outcome);
      await form(kid, status === 'not started' ? '' : 'Has done the work of the next level for most of this year.', status === 'not started' ? '' : 'Would lead a larger team across two locations.', status);
      if (year === NOW + 1 && outcome === 'on the radar') slate.push({ id: kid, p });
      const asked = new Set<number>();
      for (let tries = 0; status !== 'not started' && asked.size < 3 && tries < 200; tries++) {
        const s = r.pick(senior[rank]!);
        let works = false; for (let b: Person | null = s; b; b = b.boss) if (b.id === p.id) works = true;
        if (!works && s.id !== p.boss!.id) asked.add(s.id);
      }
      let k = 0; for (const s of asked) await sponsor(kid, s, r.pick(['client', 'partner', 'advisor or mentor', 'colleague']), k++ < confirmed ? 'confirmed' : 'asked');
      const ok = outcome !== 'not eligible';
      if (checked) await eligible(kid, ok, hrFor(p));
      if (!ok) await reason(kid, r.pick(['Less than a year in level', 'Open conduct matter', 'Mandatory training not complete']));
      
    };
    const wanted = new Set<string>([STORY.kofi, STORY.stephen, STORY.mei, STORY.elena]);
    for (const p of firm.people) {
      if (!p.boss || p.level === 'Managing Director') continue;
      if (wanted.has(p.no)) { await nominate(p, 2027, 'on the radar', p.no === STORY.kofi || p.no === STORY.stephen ? 2 : 3); continue; }
      if (p.cast) continue;
      if (r.chance(0.035)) await nominate(p, 2027, r.chance(0.05) ? 'not eligible' : 'on the radar', r.chance(0.85) ? 3 : 2);
      else if (r.chance(0.02)) await nominate(p, r.pick([2025, 2026]), r.pick(['not promoted', 'declined', 'taken off', 'not eligible']), 2);
    }
    const position = db.table('position', { id: 'int', title: 'text', layer: 'int', unit_id: 'int', skills: 'text[]', status: 'text', incumbent_id: 'int' });
    const successor = db.table('successor', { id: 'int', position_id: 'int', person_id: 'int', horizon: 'text', needs: 'text', named_by: 'int', disclosed: 'bool' });
    let pid = 0, sid = 0;
    for (const u of firm.units) for (const l of u.leaders) {
      const p = firm.people[l - 1]!;
      if (p.layer > 4) continue;
      await position(++pid, `Head of ${u.name}`, p.layer, u.id, '{Direction,"Building teams","Commercial judgment"}', 'filled', p.id);
      if (!p.boss) continue;
      for (const s of p.reports.filter((x) => x.reports.length).slice(0, r.int(0, 3))) await successor(++sid, pid, s.id, r.pick(['now', '1 to 2 years', '3 or more years']), 'Wider commercial experience', p.boss.id, r.chance(0.15));
    }
    await db.finish('promotion_case'); await db.finish('position'); await db.finish();

    // The people we follow: this January's slate, the next radar, and some who were considered before.
    const cast1 = (no: string) => firm.by.get(no)!, named = (n: string) => firm.people.find((p) => p.cast && p.name === n)!;
    for (const no of [STORY.ines, STORY.amanda, STORY.arjun]) await nominate(cast1(no), 2027, 'on the radar', 3);
    for (const n of ['Lucas Meyer', 'Nadia Haddad']) await nominate(named(n), 2027, 'on the radar', 3);
    await nominate(named('Tara Singh'), 2027, 'not eligible', 3);
    await nominate(cast1(STORY.helen), 2026, 'declined', 3);
    await nominate(cast1(STORY.omar), 2026, 'taken off', 2);
    await nominate(cast1(STORY.claire), 2028, 'on the radar', 0, 'not started', false);
    await nominate(cast1(STORY.ravi), 2028, 'on the radar', 1, 'draft', false);
    const elsewhere = firm.people.find((p) => !p.cast && p.level === 'Executive Director' && p.boss && p.business.name !== 'Technology' && p.layer === 5)!;
    await nominate(elsewhere, 2028, 'on the radar', 2, 'draft', false);
    await sponsor(kid, david, 'partner', 'asked');
    // Every unit has decided, except the four still to come.
    const above4 = new Set([tech.id, unitNamed('Client Technology'), unitNamed('Wealth Technology')]);
    for (const { id: k, p } of slate) for (let u = firm.units.find((x) => x.id === p.unit.id); u && u.kind !== 'firm'; u = firm.units.find((x) => x.id === u!.parent)) if (u.leaders.length && !u.leaders.includes(p.id) && !above4.has(u.id)) await decision(k, u.id, u.leaders[0]!, 'approve', '2026-12-10');
    await db.finish('promotion_case'); await db.finish();
    await c.query("update sponsorship set answer = 'declined' where answer = 'asked' and case_id = (select id from promotion_case where person_id = $1 and radar_year = 2027)", [id(STORY.stephen)]);

    // ---------- Ratings are signed off from the bottom up. Four people have yet to sign. ----------
    const signoff = db.table('rating_signoff', { unit_id: 'int', year: 'int', round: 'text', signed_by: 'int', on_date: 'date' });
    const change = db.table('rating_change', { person_id: 'int', year: 'int', round: 'text', by_id: 'int', on_date: 'date', in_review: 'bool', what_was: 'text', how_was: 'text', what: 'text', how: 'text' });
    const waiting = new Set([1, tech.id, unitNamed('Client Technology'), unitNamed('Wealth Technology')]);
    for (const u of firm.units) {
      if (!u.leaders.length) continue;
      await signoff(u.id, NOW - 1, 'final', u.leaders[0]!, `${NOW - 1}-12-17`);
      if (!waiting.has(u.id)) await signoff(u.id, NOW, 'final', u.leaders[0]!, '2026-12-11');
    }
    const finals = (await c.query<{ id: number; what: string; how: string; by: number }>("select r.person_id as id, r.what, r.how, h.leader_id as by from rating r join hierarchy h on h.person_id = r.person_id and h.depth = 2 join unit_leader l on l.person_id = h.leader_id join directory d on d.person_id = r.person_id and d.unit_id = l.unit_id where r.year = $1 and r.round = 'final' and r.person_id % 17 = 3 order by 1", [NOW])).rows;
    const cast = new Set(firm.people.filter((p) => p.cast).map((p) => p.id));
    for (const f of finals) if (!cast.has(f.id)) await change(f.id, NOW, 'final', f.by, '2026-12-08', false, f.what === 'Achiever' ? 'Standout' : 'Achiever', f.how, f.what, f.how);
    await db.finish();

    // ---------- Where the seasons stand today ----------
    const configs = (await c.query<{ config: SeasonConfig }>('select config from season_config')).rows.map((x) => x.config);
    const facts = new Proxy({}, { get: () => true }) as Record<string, boolean>;
    const signedOn: Record<string, string> = { 'eligibility-checked': '2026-11-06', 'mid-closed': '2026-06-30', 'upward-closed': '2026-11-02' };
    for (const config of configs) for (const country of [null, ...Object.keys(config.variants ?? {})]) {
      let s = advance(config, start(config), NOW, TODAY);
      for (const ph of config.phases) if (ph.gate && signedOn[ph.gate.id]) s = sign(config, s, NOW, { gate: ph.gate.id, by: rest[0]!.id, roles: ['hr', 'leader', 'committee'], at: `${signedOn[ph.gate.id]}T17:00:00Z`, facts });
      await c.query('insert into season (id, year, country, state) values ($1, $2, $3, $4)', [config.id, NOW, country, advance(config, s, NOW, TODAY)]);
      await c.query('insert into season (id, year, country, state) values ($1, $2, $3, $4)', [config.id, NOW + 1, country, start(config)]);
    }
    // New records carry on after the ones loaded here.
    for (const t of ['objective', 'goal', 'feedback', 'promotion_case']) await c.query(`select setval(pg_get_serial_sequence('${t}', 'id'), (select max(id) from ${t}))`);
    await c.query('commit');
    await c.query('analyze');
    return { ...db.counts(), units: firm.units.length, managers: firm.people.filter((p) => p.reports.length).length, layers: firm.people.reduce((m, p) => Math.max(m, p.layer), 0) };
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  } finally {
    await c.end();
  }
}

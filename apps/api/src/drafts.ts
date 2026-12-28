import type { Sql } from '@talent/db';
import type { Drafted } from './contract.ts';

/** One record a draft may use, and the words that name it on screen. */
export interface Fact { kind: 'goal' | 'feedback' | 'note' | 'thread' | 'upward'; good: boolean; says: string; from: string }
export type Section = 'what' | 'how' | 'why' | 'next' | 'talk';
export interface Subject { name: string; first: string; to?: string }
/** Whatever writes drafts. The AI service will be one of these. It gets facts it is allowed to read and nothing else, and it must name the ones it used. */
export interface DraftWriter { sample: boolean; write(section: Section, who: Subject, facts: Fact[]): Promise<{ text: string; used: Fact[] } | null> }

const list = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
const quote = (f: Fact) => `“${f.says.replace(/[.“”]+$/g, '')}.”`;
/** Stands in until an AI model is chosen. It puts real records into set sentences, so every word can be traced, and every draft is labeled a sample. */
export const sampleWriter: DraftWriter = {
  sample: true,
  async write(section, { first, to }, facts) {
    const goals = facts.filter((f) => f.kind === 'goal'), met = goals.filter((f) => f.good), open = goals.filter((f) => !f.good), said = facts.filter((f) => f.kind === 'feedback'), good = said.filter((f) => f.good), grow = said.filter((f) => !f.good), notes = facts.filter((f) => f.kind === 'note'), threads = facts.filter((f) => f.kind === 'thread'), upward = facts.filter((f) => f.kind === 'upward');
    const used: Fact[] = [], out: string[] = [], use = (text: string, ...from: Fact[]) => { if (from.length) { out.push(text); used.push(...from); } };
    const giver = (f: Fact) => f.from.split(',')[0]!;
    if (section === 'what' || section === 'why') {
      if (met.length) use(`${first} met ${met.length === goals.length ? (goals.length === 1 ? 'the one goal set' : `all ${goals.length} goals`) : `${met.length} of ${goals.length} goals`} this year, including ${list(met.slice(0, 2).map((g) => g.says.charAt(0).toLowerCase() + g.says.slice(1)))}.`, ...met.slice(0, 2));
      else if (goals.length) use(`${first} worked on ${goals.length === 1 ? 'one goal' : `${goals.length} goals`} this year.`, ...goals.slice(0, 2));
      if (section === 'why') for (const f of good.slice(0, 2)) use(`${giver(f)} said: ${quote(f)}`, f);
      if (section === 'what' && open.length) use(`Still open at the end of the year: ${list(open.slice(0, 2).map((g) => g.says.charAt(0).toLowerCase() + g.says.slice(1)))}.`, ...open.slice(0, 2));
    }
    if (section === 'how') {
      for (const f of good.slice(0, 2)) use(`${giver(f)} said: ${quote(f)}`, f);
      if (upward[0]) use(upward[0].says, upward[0]);
      if (grow[0]) use(`One thing to work on came from ${giver(grow[0])}: ${quote(grow[0])}`, grow[0]);
      if (notes[0]) use(`In your own notes: ${quote(notes[0])}`, notes[0]);
      const t = threads[0]; if (t) use(t.says, t);
    }
    if (section === 'next') {
      if (met[0]) use(`At ${to ?? 'the next level'}, ${first} would build on ${met[0].says.charAt(0).toLowerCase() + met[0].says.slice(1)}.`, met[0]);
      for (const f of grow.slice(0, 1)) use(`An area to grow into it: ${quote(f)}`, f);
    }
    if (section === 'talk') {
      if (met[0]) use(`Start with what went well: ${met[0].says.charAt(0).toLowerCase() + met[0].says.slice(1)}.`, met[0]);
      if (good[0]) use(`Pass on what ${giver(good[0])} said: ${quote(good[0])}`, good[0]);
      if (open[0]) use(`Ask what got in the way of this one: ${open[0].says.charAt(0).toLowerCase() + open[0].says.slice(1)}.`, open[0]);
      if (grow[0]) use(`Agree one next step on this: ${quote(grow[0])}`, grow[0]);
    }
    return out.length ? { text: out.join(section === 'talk' ? '\n' : ' '), used } : null;
  },
};

/**
 * The facts a draft may use about one person in one year. Run it with the purpose `review_draft`: the database then leaves out feedback that was not shared with everyone.
 * Notes are only ever the ones the person asking wrote.
 */
export async function factsFor(sql: Sql, person: number, year: number, { notes }: { notes: boolean }): Promise<Fact[]> {
  const goals = await sql<{ text: string; status: string }>("select text, status from goal where person_id = $1 and year = $2 order by status = 'Met' desc, source = 'self', id", [person, year]);
  const said = await sql<{ text: string; from: string; good: boolean; term: string }>("select f.text, p.name as from, bool_or(t.kind = 'strength') as good, min(l.label) as term from feedback f join person p on p.id = f.giver_id join feedback_term t on t.feedback_id = f.id join list_term l on l.id = t.term_id where f.subject_id = $1 and extract(year from f.given_on) = $2 and f.visibility = 'both' group by f.id, p.name order by f.given_on desc, f.id desc limit 12", [person, year]);
  const own = notes ? await sql<{ text: string; on: string }>("select text, to_char(written_on, 'FMDD FMMonth') as on from note where subject_id = $1 and author_id = app.actor() and text is not null and extract(year from written_on) = $2 order by written_on desc limit 3", [person, year]) : [];
  const threads = await sql<{ term: string; status: string; opened: number }>('select l.label as term, t.status, t.opened_year as opened from thread t join list_term l on l.id = t.term_id where t.person_id = $1 and (t.closed_year = $2 or t.reopened_year = $2) order by t.id desc limit 2', [person, year]);
  return [
    ...goals.map((g): Fact => ({ kind: 'goal', good: g.status === 'Met', says: g.text, from: `Goal, ${g.status.toLowerCase()}` })),
    ...said.map((f): Fact => ({ kind: 'feedback', good: f.good, says: f.text, from: `${f.from}, ${f.term.toLowerCase()}` })),
    ...own.map((n): Fact => ({ kind: 'note', good: true, says: n.text, from: `Your note, ${n.on}` })),
    ...threads.map((t): Fact => ({ kind: 'thread', good: t.status === 'closed', says: t.status === 'closed' ? `${t.term}, a focus since ${t.opened}, can close.` : `${t.term} has come back as a focus.`, from: `Focus area, ${t.term.toLowerCase()}` })),
  ];
}
export async function draft(writer: DraftWriter, section: Section, who: Subject, facts: Fact[]): Promise<Drafted | null> {
  const d = await writer.write(section, who, facts);
  // Nothing without a source is ever shown.
  if (!d || !d.used.length || d.used.some((f) => !facts.includes(f))) return null;
  return { text: d.text, sources: [...new Set(d.used.map((f) => (f.kind === 'goal' ? `${f.from}: ${f.says}` : f.from)))], sample: writer.sample };
}

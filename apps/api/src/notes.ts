import type { FastifyInstance } from 'fastify';
import type { Sql } from '@talent/db';
import { ID, Missing, TEXT, body, like, type Ctx } from './ctx.ts';
import type { Found, NoteView, PersonNotes } from './contract.ts';

/** Notes someone may read about one person. The database has already left out the rest. */
export async function notesOn(sql: Sql, person: number, hr: boolean): Promise<NoteView[]> {
  const rows = await sql<{ id: number; text: string | null; author: string; authorId: number; role: 'manager' | 'leader' | 'hr'; on: string; editor: string | null; edited_on: string | null; removed_on: string | null; remover: string | null; goal: string | null; mine: boolean; shared: string[] | null; before: { text: string; by: string }[] | null }>(`
    select n.id, n.text, a.name as author, n.author_id as "authorId", n.author_role as role, n.written_on::text as on, e.name as editor, n.edited_on::text, n.removed_on::text, x.name as remover, g.text as goal, n.author_id = app.actor() as mine,
      (select array_agg(p.name order by p.name) from person p where p.id = any (n.shared_with)) as shared,
      (select json_agg(json_build_object('text', v.text, 'by', p.name) order by v.version desc) from note_version v join person p on p.id = v.changed_by where v.note_id = n.id) as before
    from note n join person a on a.id = n.author_id left join person e on e.id = n.edited_by left join person x on x.id = n.removed_by left join goal g on g.id = n.goal_id
    where n.subject_id = $1 order by n.written_on desc, n.id desc limit 60`, [person]);
  return rows.filter((n) => !n.removed_on || n.mine || hr).map((n) => ({
    id: n.id, text: n.text, author: n.author, role: n.role, on: n.on, goal: n.goal, shared: n.shared ?? [], mine: n.mine, canChange: !n.removed_on && (n.mine || hr),
    edited: n.editor && !n.removed_on ? { by: n.editor, on: n.edited_on! } : null, removed: n.removed_on ? { by: n.remover!, on: n.removed_on } : null, earlier: hr ? (n.before ?? []) : [],
  }));
}

export function notes(app: FastifyInstance, { run, policy, today }: Ctx) {
  // Anyone can find anyone by name. This is the directory, and nothing more.
  app.get<{ Querystring: { q?: string; mine?: string } }>('/api/find', (req) => run(req, 'browse', async (sql): Promise<Found[]> => {
    const q = like(req.query.q);
    if (!q || q.length < 2) return [];
    return sql<Found>(`select person_id as id, name, job, level, unit, city from directory where (name ilike $1 || '%' or name ilike '% ' || $1 || '%' or no ilike $1 || '%') and person_id <> app.actor() and ($2::boolean is not true or app.leads(person_id)) order by name ilike $1 || '%' desc, name limit 8`, [q, req.query.mine === 'yes']);
  }));

  const view = async (sql: Sql, person: number): Promise<PersonNotes> => {
    const at = await policy.standing(sql, person);
    const hr = at.relations.includes('hr'), leads = at.relations.includes('leads');
    if (!hr && !leads) throw new Missing();
    const [who] = await sql<{ name: string; job: string; unit: string }>('select name, job, unit from directory where person_id = $1', [person]);
    const share = leads ? await sql<{ id: number; name: string }>('select d.person_id as id, d.name from hierarchy h join directory d on d.person_id = h.leader_id where h.person_id = $1 and h.leader_id <> app.actor() order by h.depth limit 3', [person]) : [];
    return { person: { id: person, ...who! }, notes: await notesOn(sql, person, hr), share, asHr: hr && !leads };
  };
  app.get<{ Params: { person: string } }>('/api/notes/:person', (req) => run(req, 'browse', (sql) => view(sql, Number(req.params.person))));
  app.post<{ Body: { person: number; text: string; goal?: number | null; workflow: string; share?: number[] } }>('/api/notes', body({ person: ID, text: TEXT, goal: { type: ['integer', 'null'] }, workflow: { enum: ['Goals', 'E360', 'Feedback', 'Evaluate', 'Promote', 'Notes'] }, share: { type: 'array', maxItems: 3, items: ID } }, ['person', 'text', 'workflow']), (req) => run(req, 'browse', async (sql, me) => {
    const b = req.body;
    await policy.require({ actor: me, action: 'note.write', subject: b.person, purpose: 'browse', layer: 'data' }, sql);
    const at = await policy.standing(sql, b.person);
    const role = !at.relations.includes('leads') ? 'hr' : at.relations.includes('direct_manager') ? 'manager' : 'leader';
    const others = role === 'hr' ? [] : (await sql<{ id: number }>('select leader_id as id from hierarchy where person_id = $1 and leader_id = any ($2)', [b.person, b.share ?? []])).map((x) => x.id);
    await sql('insert into note (subject_id, author_id, author_role, written_on, workflow, goal_id, text, shared_with) values ($1, $2, $3, $4, $5, (select id from goal where id = $6 and person_id = $1), $7, $8)', [b.person, me, role, today(), b.workflow, b.goal ?? null, b.text.trim(), others]);
    return view(sql, b.person);
  }));

  const change = async (sql: Sql, id: number, me: number) => {
    const [n] = await sql<{ subject: number; mine: boolean }>('select subject_id as subject, author_id = app.actor() as mine from note where id = $1', [id]);
    if (!n) throw new Missing();
    await policy.require({ actor: me, action: 'note.edit', subject: n.subject, purpose: 'browse', layer: 'data', facts: { author: n.mine } }, sql);
    return n.subject;
  };
  app.patch<{ Params: { id: string }; Body: { text: string } }>('/api/notes/:id', body({ text: TEXT }), (req) => run(req, 'browse', async (sql, me) => {
    const person = await change(sql, Number(req.params.id), me);
    if (!(await sql('update note set text = $2 where id = $1 returning id', [req.params.id, req.body.text.trim()])).length) throw new Missing();
    return view(sql, person);
  }));
  app.delete<{ Params: { id: string } }>('/api/notes/:id', (req) => run(req, 'browse', async (sql, me) => {
    const person = await change(sql, Number(req.params.id), me);
    if (!(await sql('update note set text = null where id = $1 returning id', [req.params.id])).length) throw new Missing();
    return view(sql, person);
  }));
  app.post<{ Params: { id: string } }>('/api/notes/:id/undo', (req) => run(req, 'browse', async (sql, me) => {
    const person = await change(sql, Number(req.params.id), me);
    const [r] = await sql<{ ok: boolean }>('select app.restore_note($1) as ok', [req.params.id]);
    if (!r!.ok) throw new Missing();
    return view(sql, person);
  }));
}

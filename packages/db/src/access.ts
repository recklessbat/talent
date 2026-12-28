import type pg from 'pg';
import { checkRules, decide, type AccessRequest, type Decision, type Layer, type Purpose, type Relation, type Rule, type Standing } from '@talent/core';
import { as, type Sql } from './client.ts';

export class NotAllowed extends Error {
  decision: Decision;
  constructor(decision: Decision) {
    super('Not available');
    this.decision = decision;
  }
}

/** Answers every access question with one function, from configuration held in the database. */
export class Policy {
  #pool: pg.Pool;
  #rules: Rule[] = [];
  constructor(pool: pg.Pool) {
    this.#pool = pool;
  }
  async load(): Promise<void> {
    const { rows } = await this.#pool.query<{ rule: Rule }>("select set_config('app.actor', '', false)").then(() => this.#pool.query('select rule from policy_rule order by id'));
    const rules = rows.map((r) => r.rule);
    const wrong = checkRules(rules);
    if (wrong.length) throw new Error(`Access rules were not loaded: ${wrong.join('; ')}`);
    this.#rules = rules;
  }
  get rules(): readonly Rule[] {
    return this.#rules;
  }
  async standing(sql: Sql, subject: number | null): Promise<Standing> {
    const [row] = await sql<Omit<Standing, 'today'> & { today: string }>('select relations, roles, country, current_date::text as today from app.standing($1)', [subject]);
    return row!;
  }
  /** The same answer when the standing is already known, for a page that asks several questions about one person. */
  answer(req: AccessRequest, at: Standing): Decision {
    return decide(this.#rules, req, at);
  }
  /** For a list: may people who stand like this see this kind of record at all? The database still decides row by row. */
  forGroup(ask: { actor: number; action: string; relation: Relation; purpose: Purpose; layer: Layer }): boolean {
    const at: Standing = { relations: [ask.relation], roles: ['employee'], country: null, today: new Date().toISOString().slice(0, 10) };
    return decide(this.#rules, { actor: ask.actor, action: ask.action, subject: 0, purpose: ask.purpose, layer: ask.layer }, at).effect === 'allow';
  }
  /** Where a feature is allowed, out of the countries on a page. Someone in any other country is left out before anything is worked out. */
  countries(ask: { actor: number; action: string; relation: Relation; purpose: Purpose; layer: Layer }, among: string[]): string[] {
    const today = new Date().toISOString().slice(0, 10);
    return among.filter((country) => decide(this.#rules, { actor: ask.actor, action: ask.action, subject: 0, purpose: ask.purpose, layer: ask.layer }, { relations: [ask.relation], roles: ['employee'], country, today }).effect === 'allow');
  }
  async decide(req: AccessRequest, within?: Sql): Promise<Decision> {
    const run = async (sql: Sql) => decide(this.#rules, req, await this.standing(sql, req.subject));
    return within ? run(within) : as(this.#pool, { actor: req.actor, purpose: req.purpose }, run);
  }
  /** Stops here unless the answer is a plain yes. The person is told it is not available, never why. */
  async require(req: AccessRequest, within?: Sql): Promise<void> {
    const d = await this.decide(req, within);
    if (d.effect !== 'allow') throw new NotAllowed(d);
  }
}

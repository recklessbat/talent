import type pg from 'pg';
import { checkRules, decide, type AccessRequest, type Decision, type Rule, type Standing } from '@talent/core';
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

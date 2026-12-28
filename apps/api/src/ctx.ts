import type { FastifyRequest } from 'fastify';
import type { Purpose } from '@talent/core';
import type { Policy, Sql } from '@talent/db';
import type { Drafted, Me, Process, Scope } from './contract.ts';
import type { Section, Subject } from './drafts.ts';

/** Nothing here for this person. Hidden and missing look the same. */
export class Missing extends Error {}
/** The request was understood and cannot happen, for a reason the person can act on. */
export class Says extends Error {}

export interface Ctx {
  policy: Policy;
  today: () => string;
  year: () => number;
  /** Everything runs in one transaction, as one person, for one purpose. */
  run: <T>(req: FastifyRequest, purpose: Purpose, work: (sql: Sql, me: number) => Promise<T>) => Promise<T>;
  whoAmI: (sql: Sql, me: number) => Promise<Me>;
  setting: <T>(sql: Sql, key: string) => Promise<T>;
  /** Writes drafts for a request: Claude when the server has a key, labeled samples when it does not. */
  drafts: <S extends Section>(req: FastifyRequest, sections: readonly S[], gather: (sql: Sql, me: number) => Promise<{ person: number; year: number; who: Subject }>) => Promise<Record<S, Drafted | null>>;
  /** The nine processes as they stand for this person today. */
  processes: (sql: Sql, me: number) => Promise<Process[]>;
}

/** One person as every list shows them. */
export const ROW = `d.person_id as id, d.no, d.name, d.job, d.level, d.since::text, d.since_why as "sinceWhy", d.unit, d.parent, d.manager, d.manager_id as "managerId", d.city, d.country::text, d.hired::text, d.directs, d.total`;
export const WHICH: Record<Scope, string> = { directs: 'v.direct', organization: 'v.leads', coverage: 'v.hr' };
export const FROM = (scope: Scope, joins = '') => `from coverage v join directory d on d.person_id = v.person_id ${joins} where v.viewer_id = app.actor() and ${WHICH[scope]}`;
export const scopesOf = (who: Me): Scope[] => [...(who.directs ? (['directs'] as const) : []), ...(who.total > who.directs || who.roles.includes('leader') ? (['organization'] as const) : []), ...(who.roles.includes('hr') ? (['coverage'] as const) : [])];
export const pickScope = (who: Me, wanted: string | undefined, not: Scope[] = []): Scope => { const all = scopesOf(who).filter((s) => !not.includes(s)); const s = all.includes(wanted as Scope) ? (wanted as Scope) : all[0]; if (!s) throw new Missing(); return s; };
/** Text a person typed, made safe to look for. */
export const like = (q: string | undefined) => q?.trim().replace(/[\\%_]/g, '\\$&') || null;

const words = (max: number) => ({ type: 'string', minLength: 1, maxLength: max, pattern: '\\S' }) as const;
export const TEXT = words(4000);
export const SHORT = words(300);
export const ID = { type: 'integer', minimum: 1 } as const;
/** Refuses anything a handler did not ask for. */
export const body = (properties: Record<string, object>, required: string[] = Object.keys(properties)) => ({ schema: { body: { type: 'object', additionalProperties: false, required, properties } } });
export const params = (...names: string[]) => ({ type: 'object', properties: Object.fromEntries(names.map((n) => [n, ID])) });

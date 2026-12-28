import type { Layer, Purpose, RatingState, Relation, Role, Visibility } from './types.ts';

export type Effect = 'allow' | 'mask' | 'deny';

/** What is true of the record or the moment. Only what a rule needs. */
export interface Facts {
  author?: boolean;
  sharedWithActor?: boolean;
  authorRole?: 'manager' | 'leader' | 'hr';
  visibility?: Visibility;
  ratingState?: RatingState;
  released?: boolean;
  disclosed?: boolean;
  sponsor?: boolean;
  submitted?: boolean;
  /** The upward campaign has closed. */
  campaignClosed?: boolean;
  /** At least the minimum number of people answered. */
  enoughResponses?: boolean;
}

export interface Rule {
  id: string;
  /** One sentence a reviewer can check. */
  says: string;
  layer: Layer | 'any';
  /** `rating.read`, or `rating.*` for every action on a record type. */
  action: string;
  /** The relation needed. Omit when `roles` or `when` decides on its own. */
  who?: Relation[];
  roles?: Role[];
  purposes?: Purpose[];
  exceptPurposes?: Purpose[];
  when?: { [K in keyof Facts]?: Facts[K] | Facts[K][] };
  /** Limits the rule to people who work in these countries. Such a rule may only narrow access. */
  countries?: string[];
  effect: Effect;
  owner: string;
  from: string;
  to?: string;
}

export interface AccessRequest {
  actor: number;
  action: string;
  /** Null when the action is not about a person, such as editing a season. */
  subject: number | null;
  purpose: Purpose;
  layer: Layer;
  facts?: Facts;
}

/** Looked up by the policy service, never supplied by the caller. */
export interface Standing {
  relations: Relation[];
  roles: Role[];
  /** Where the subject works. */
  country: string | null;
  today: string;
}

export interface Decision {
  effect: Effect;
  /** The rule that decided it, for the audit trail. */
  rule: string;
}

/**
 * Rules that hold whatever an administrator configures. They only ever deny.
 * Everything else lives in config/policy.json.
 */
export const FIXED: readonly Rule[] = (
  [
    ['ai-never-rates', 'AI never sets a rating.', 'ai', 'rating.set'],
    ['ai-never-ranks', 'AI never scores or ranks people.', 'ai', 'person.rank'],
    ['ai-never-picks-successors', 'AI never picks a successor.', 'ai', 'successor.name'],
    ['ai-never-nominates', 'AI never puts anyone forward for promotion.', 'ai', 'case.nominate'],
    ['ai-never-decides', 'AI never approves, sends back or declines a promotion.', 'ai', 'case.decide'],
    ['ai-never-submits', 'AI never submits a review.', 'ai', 'review.submit'],
    ['ai-never-signs', 'AI never signs a gate.', 'ai', 'gate.sign'],
    ['audit-is-permanent', 'Nobody changes the audit trail.', 'any', 'audit.change'],
  ] as const
).map(([id, says, layer, action]) => ({ id, says, layer, action, effect: 'deny', owner: 'Fixed in code', from: '2027-01-01' }));

const matchesAction = (pattern: string, action: string) =>
  pattern === action || (pattern.endsWith('.*') && action.startsWith(pattern.slice(0, -1)));

function matches(rule: Rule, req: AccessRequest, at: Standing): boolean {
  if (rule.owner !== 'Fixed in code' && (at.today < rule.from || (rule.to !== undefined && at.today > rule.to))) return false;
  if (rule.layer !== 'any' && rule.layer !== req.layer) return false;
  if (!matchesAction(rule.action, req.action)) return false;
  if (rule.countries && (at.country === null || !rule.countries.includes(at.country))) return false;
  if (rule.who && !rule.who.some((r) => r === 'anyone' || at.relations.includes(r))) return false;
  if (rule.roles && !rule.roles.some((r) => at.roles.includes(r))) return false;
  if (rule.purposes && !rule.purposes.includes(req.purpose)) return false;
  if (rule.exceptPurposes?.includes(req.purpose)) return false;
  for (const [key, want] of Object.entries(rule.when ?? {})) {
    const got = req.facts?.[key as keyof Facts];
    if (Array.isArray(want) ? !(want as unknown[]).includes(got) : got !== want) return false;
  }
  return true;
}

/**
 * One function answers every access question.
 * Deny beats mask, mask beats allow, and nothing matching means no.
 */
export function decide(rules: readonly Rule[], req: AccessRequest, at: Standing): Decision {
  const fixed = FIXED.find((r) => matches(r, req, at));
  if (fixed) return { effect: 'deny', rule: fixed.id };
  let best: Decision = { effect: 'deny', rule: 'no-rule-allows-it' };
  for (const rule of rules) {
    if (!matches(rule, req, at)) continue;
    if (rule.effect === 'deny') return { effect: 'deny', rule: rule.id };
    if (rule.effect === 'mask' && best.effect !== 'mask') best = { effect: 'mask', rule: rule.id };
    if (rule.effect === 'allow' && best.effect === 'deny') best = { effect: 'allow', rule: rule.id };
  }
  // A mask with nothing to mask is still a no.
  if (best.effect === 'mask' && !rules.some((r) => r.effect === 'allow' && matches(r, req, at))) return { effect: 'deny', rule: 'no-rule-allows-it' };
  return best;
}

/** Problems that must stop a rule set from loading. */
export function checkRules(rules: readonly Rule[]): string[] {
  const out: string[] = [];
  const seen = new Set(FIXED.map((r) => r.id));
  for (const r of rules) {
    if (seen.has(r.id)) out.push(`${r.id}: used twice`);
    seen.add(r.id);
    if (r.countries && r.effect === 'allow') out.push(`${r.id}: a country rule may only narrow access, so it cannot allow`);
    if (r.effect === 'allow' && !r.who && !r.roles && !r.when) out.push(`${r.id}: allows everyone; name who it is for`);
    if (!r.owner) out.push(`${r.id}: has no owner`);
    if (!/^\d{4}-\d\d-\d\d$/.test(r.from)) out.push(`${r.id}: needs a start date`);
    if (r.to && r.to < r.from) out.push(`${r.id}: ends before it starts`);
  }
  return out;
}

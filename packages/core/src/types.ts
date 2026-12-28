/** Shared vocabulary. These words are used in code, in the database and on screen. */

export const LEVELS = ['Analyst', 'Associate', 'Vice President', 'Executive Director', 'Managing Director'] as const;
export type Level = (typeof LEVELS)[number];

export const RATINGS = ['Standout', 'Achiever', 'Needs Improvement'] as const;
export type RatingValue = (typeof RATINGS)[number];
export const SHORT: Record<RatingValue, string> = { Standout: 'SO', Achiever: 'A', 'Needs Improvement': 'NI' };

export type Layer = 'data' | 'feature' | 'ai';

/**
 * How the person asking stands to the person asked about.
 * `leads` covers the reporting line and any unit they lead, including co-led ones.
 * Nobody has any relation to themselves except `self`, whatever roles they hold.
 */
export type Relation = 'self' | 'direct_manager' | 'leads' | 'hr' | 'anyone';

export type Role = 'employee' | 'manager' | 'leader' | 'hr' | 'admin' | 'committee' | 'auditor';

export const PURPOSES = ['browse', 'e360', 'compare', 'review', 'review_draft', 'self_evaluation', 'calibrate', 'promote'] as const;
/** Why the information is needed. The same record can be fair to use for one purpose and not for another. */
export type Purpose = (typeof PURPOSES)[number];

export type Visibility = 'employee' | 'manager' | 'both';
export type RatingState = 'open' | 'closed' | 'locked';

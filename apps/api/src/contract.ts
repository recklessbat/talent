import type { Level, PhaseStatus, RatingValue, Role, SeasonConfig } from '@talent/core';

/** What the server sends. The screens import these types, so a change here shows up as an error there. */
export interface Me { id: number; no: string; name: string; job: string; level: Level; city: string; roles: Role[]; directs: number; total: number }
export interface Persona { no: string; name: string; says: string }

export interface Process { number: string; name: string; lens: string; status: 'open' | 'done' | 'later'; opens: string; due: string; year: number; /** When it opens again, once this year's is done. */ next?: string }
export interface LensLink { name: string; path: string | null; state: 'open' | 'always' | 'later'; opens?: string }
export interface Shell { me: Me; lenses: LensLink[]; year: Process[]; today: string }

export interface Need { title: string; detail: string; due: string | null; action: string; path: string }
export interface Home { headline: string; needs: Need[]; notices: { id: number; says: string; about: string | null; at: string }[] }

export type Scope = 'directs' | 'organization' | 'coverage';
export const SORTS = ['name', 'level', 'unit', 'manager', 'city', 'hired'] as const;
export interface RosterQuery { scope: Scope; q?: string; level?: string; country?: string; sort?: (typeof SORTS)[number]; dir?: 'asc' | 'desc'; page?: number }
export interface Ratings { year: number; what: RatingValue; how: RatingValue }
export interface RosterRow { id: number; no: string; name: string; job: string; level: Level; since: string; sinceWhy: string; unit: string; parent: string | null; manager: string | null; managerId: number | null; city: string; country: string; hired: string; directs: number; total: number; ratings?: Ratings[] }
export interface Roster { rows: RosterRow[]; total: number; page: number; size: number; levels: { level: Level; n: number }[]; countries: string[]; scopes: Scope[] }

export interface TimelineItem { on: string; what: string; detail: string }
export interface UpwardYear { year: number; shown: boolean; answered: number | null; asked: number | null; scores: { area: string; average: number | null }[]; strengths: string[]; development: string[] }
/** A panel someone may not see is left out. Nothing says it was. */
export interface Profile {
  person: RosterRow; pronounced?: string; /** The person asking leads them, and can ask for feedback or nominate. */ leads: boolean;
  timeline?: TimelineItem[]; ratings?: Ratings[]; goals?: { id: number; year: number; text: string; source: string; status: string; latest: string | null }[];
  themes?: { term: string; kind: 'strength' | 'development'; n: number }[]; threads?: { term: string; status: string; opened: number; closed: number | null; reopened: number | null }[];
  pay?: { year: number; base: number; bonus: number; currency: string }[]; upward?: UpwardYear[];
  notes?: NoteView[];
}

export interface SeasonPhase { id: string; name: string; opens: string; due: string; status: PhaseStatus; lens: string; gate?: { id: string; says: string; signedBy: Role; signed: { by: string; at: string } | null; left: string[]; mine: boolean } }
export interface SeasonView { id: string; name: string; accent: string; kind: SeasonConfig['kind']; owner: string; year: number; country: string | null; version: number; status: 'scheduled' | 'open' | 'closed'; phases: SeasonPhase[]; sentBack: { to: string; by: string; at: string }[]; canSendBack: boolean; canClose: boolean }
export interface SeasonAdmin { config: SeasonConfig; version: number }

// ---------- Notes and the directory ----------
export interface Found { id: number; name: string; job: string; level: Level; unit: string; city: string }
export interface NoteView { id: number; text: string | null; author: string; role: 'manager' | 'leader' | 'hr'; on: string; goal: string | null; shared: string[]; mine: boolean; canChange: boolean; edited: { by: string; on: string } | null; removed: { by: string; on: string } | null; /** HR only: the wording before each edit, newest first. */ earlier: { text: string; by: string }[] }
export interface PersonNotes { person: { id: number; name: string; job: string; unit: string }; notes: NoteView[]; share: { id: number; name: string }[]; asHr: boolean }

// ---------- Goals ----------
export type GoalStatus = 'Not started' | 'On track' | 'Behind' | 'Met' | 'Not met' | 'Moved';
export type GoalSource = 'firm' | 'organization' | 'manager' | 'self';
export interface GoalView { id: number; year: number; text: string; category: string; source: GoalSource; status: GoalStatus; setBy: string | null; checkIns: { id: number; on: string; by: string; text: string }[]; partners: string[]; pinned: { id: number; source: string; text: string; on: string; mine: boolean }[] }
export interface Plan { sent: string; agreed: string | null; by: string | null }
export interface MyGoals { year: number; goals: GoalView[]; manager: string | null; nextOpen: boolean; scopes: Scope[]; leads: boolean }
export interface TeamGoals { year: number; thisYear: number; nextOpen: boolean; rows: (RosterRow & { goals: { id: number; text: string; status: GoalStatus; source: GoalSource }[]; latest: { on: string; by: string; text: string } | null; plan: 'Sent to you' | 'Agreed' | null })[]; total: number; page: number; size: number; sum: { all: number; behind: number; met: number }; scopes: Scope[]; scope: Scope }
export interface NextYear { year: number; kept: GoalView[]; ideas: { key: string; text: string; category: string; because: string; objective?: number; source?: 'firm' | 'organization' }[]; plan: Plan | null; manager: string | null }
export interface CascadePage { year: number; unit: string; start: { id: number; text: string; category: string; from: string }[]; teams: { id: number; name: string; unit: string; total: number }[]; sent: { id: number; text: string; category: string; people: number; teams: string[] }[] }

// ---------- Feedback ----------
export type Relationship = 'colleague' | 'partner' | 'client team';
export interface FeedbackItem { id: number; on: string; text: string; from: string; about: string; relationship: Relationship; visibility: 'employee' | 'manager' | 'both'; strengths: string[]; development: string[] }
export interface FeedbackAsk { id: number; from: string; about: { id: number; name: string }; prompt: string; goal: string | null; on: string; self: boolean }
export interface MyFeedback { year: number; received: FeedbackItem[]; given: FeedbackItem[]; asks: FeedbackAsk[]; sent: { id: number; to: string; about: string; status: 'asked' | 'answered' | 'declined'; on: string }[]; scopes: Scope[]; leads: boolean }
export interface Term { id: number; label: string; meaning: string | null; section: 'What' | 'How' }
export interface FeedbackAbout { person: { id: number; name: string; job: string; unit: string }; terms: Term[]; picks: number; ask: FeedbackAsk | null }
export interface AskAbout { people: { id: number; name: string }[]; suggested: { id: number; name: string; why: string }[]; goals: { id: number; text: string }[]; self: boolean }
export interface TeamFeedback { year: number; rows: (RosterRow & { colleague: number; partner: number; client: number; last: string | null })[]; total: number; page: number; size: number; thin: number; scopes: Scope[]; scope: Scope }
export interface UpwardPage { mine: UpwardYear[]; leaders: { id: number; name: string; job: string; now: number | null; before: number | null }[]; year: number; scopes: Scope[] }

// ---------- Calibrate ----------
export type Counts = Record<RatingValue, number>;
export interface Look { person: number; name: string; aspect: 'What' | 'How'; way: 'low' | 'high'; says: string; sources: string[] }
export interface CalibrateRow extends RosterRow { what: RatingValue | null; how: RatingValue | null; midWhat: RatingValue | null; midHow: RatingValue | null; /** Before the first change this round. Null when nothing changed. */ was: { what: RatingValue | null; how: RatingValue | null } | null; can: boolean; look: Look[] }
export interface SignUnit { id: number; name: string; leader: string; signed: { by: string; on: string } | null; canSendBack: boolean }
export interface CalibratePage {
  round: 'mid' | 'final'; year: number; open: boolean; due: string; scope: Scope; scopes: Scope[]; total: number; unrated: number; what: Counts; how: Counts; target: Counts | null;
  by: 'level' | 'city' | 'country'; groups: { key: string; what: Counts; how: Counts }[]; rows: CalibrateRow[]; matched: number; page: number; size: number; countries: string[];
  /** Null when nobody here can be checked. */ look: { people: number; low: number; high: number } | null; checkedUpTo: number; changed: number; units: SignUnit[]; toSign: { id: number; name: string } | null; signed: string | null;
}
export interface SignPage {
  unit: { id: number; name: string }; mine: { id: number; name: string }[]; round: 'mid' | 'final'; year: number; due: string; total: number; target: Counts | null; before: { what: Counts; how: Counts }; after: { what: Counts; how: Counts };
  changes: { id: number; name: string; by: string; whatWas: RatingValue | null; what: RatingValue; howWas: RatingValue | null; how: RatingValue }[]; changed: number; below: SignUnit[]; chain: { key: string; name: string; detail: string; state: 'waiting' | 'open' | 'done' }[];
  signed: { by: string; on: string } | null; /** Why it cannot be signed yet. */ waits: string | null; canReopen: boolean;
}

// ---------- Promote ----------
export type Decision = 'approve' | 'send back' | 'decline';
export type Outcome = 'on the radar' | 'promoted' | 'taken off' | 'declined' | 'not eligible' | 'not promoted';
export type Knows = 'client' | 'partner' | 'advisor or mentor' | 'colleague' | 'other';
/** One person on a radar. `id` is the person, `case` is the nomination. */
export interface CaseRow extends RosterRow {
  case: number; year: number; to: Level; outcome: Outcome; by: string; form: 'not started' | 'draft' | 'complete'; confirmed: number; asked: number; declined: number; eligible: boolean | null; /** HR only. */ reason?: string | null; /** The last three years, oldest first. */ recent: { year: number; what: RatingValue | null; how: RatingValue | null }[];
  /** Who has it now, in plain words. */ step: string; sentBack: boolean; decision: Decision | null;
}
export interface Shape { before: number[]; after: number[] }
export interface PromotePage {
  year: number; years: { year: number; state: 'In review' | 'Open' | 'Final' }[]; due: string | null; needed: number; scope: Scope; scopes: Scope[]; shape: Shape; moves: { year: number; levels: number[] }[]; rows: CaseRow[]; total: number; page: number; size: number;
  considered: { id: number; name: string; directs: number; total: number; no: string; level: Level; to: Level; year: number; outcome: Outcome; unit: string; sponsors: number }[]; asks: { case: number; name: string; to: Level; year: number; by: string }[];
  toApprove: { unit: string; ready: number } | null; committee: boolean;
}
export interface Sponsor { id: number; name: string; job: string; level: Level; knows: Knows; answer: 'asked' | 'confirmed' | 'declined'; note: string | null; strengths: string[]; development: string[] }
export interface CaseFull extends CaseRow { why: string; next: string; sponsors: Sponsor[] }
export interface CasePage extends CaseFull { canEdit: boolean; needed: number; openYears: number[]; suggested: { id: number; name: string; level: Level; why: string }[] }
export interface SponsorPage { case: number; person: { id: number; name: string; job: string }; to: Level; year: number; by: string; knows: Knows; answer: 'asked' | 'confirmed' | 'declined'; note: string; strengths: number[]; development: number[]; terms: Term[]; picks: number; final: boolean }
export interface ApprovePage {
  unit: { id: number; name: string }; mine: { id: number; name: string }[]; year: number; due: string; needed: number; people: number; shape: Shape; rows: CaseRow[]; lastYear: number; below: { unit: string; leader: string; n: number }[]; withManagers: number; withHr: number;
  chain: { key: string; name: string; detail: string; state: 'waiting' | 'open' | 'done' }[]; done: { approve: number; 'send back': number; decline: number; on: string } | null;
}
export interface DirectorsPage { year: number; due: string; rows: { id: number; business: string; leader: string; people: number; today: number; last: number; moving: number; waiting: number }[]; signed: { by: string; on: string } | null; canSign: boolean }
/** Text from the draft writer. While `sample` is true, no AI model wrote it. `note` says why, when one should have. */
export interface Drafted { text: string; sources: string[]; sample: boolean; note?: string; missed?: Missed | null }
/** One thing a draft leaves out, and the sentence that would add it. */
export interface Missed { says: string; add: string; source: string }

// ---------- Evaluate ----------
export type DraftState = 'written' | 'AI draft' | 'kept' | 'edited';
export interface Written { what: string; how: string; whatDraft: DraftState; howDraft: DraftState; submitted: string | null }
export interface Focus { term: string; status: 'open' | 'closed' | 'reopened'; opened: number; closed: number | null; reopened: number | null }
export interface EvaluateRow { id: number; name: string; no: string; directs: number; total: number; job: string; unit: string; manager: string | null; self: string | null; review: 'not started' | 'draft' | 'submitted'; talked: string | null; mine: boolean }
export interface EvaluateHome {
  year: number; self: { status: 'open' | 'later' | 'done'; due: string; submitted: string | null; started: boolean } | null; readouts: { year: number; on: string }[];
  writing: { status: 'open' | 'later' | 'done'; due: string; opens: string }; locked: boolean; scope: Scope | null; scopes: Scope[]; rows: EvaluateRow[]; total: number; page: number; size: number; sum: { all: number; submitted: number; self: number; talked: number };
  /** HR and leaders above: ratings changed inside a review. */ changes: { id: number; name: string; by: string; on: string; whatWas: RatingValue | null; what: RatingValue; howWas: RatingValue | null; how: RatingValue }[];
}
export interface SelfPage { year: number; due: string; open: boolean; manager: string | null; review: Written; goals: GoalView[]; feedback: FeedbackItem[]; focus: Focus[]; last: { year: number; self: { what: string; how: string } | null; manager: { what: string; how: string; by: string } | null } | null }
export interface ReviewPage {
  person: { id: number; name: string; job: string; unit: string; level: Level; directs: number }; year: number; due: string; open: boolean; team: { id: number; name: string; done: boolean }[]; canWrite: boolean;
  what: RatingValue | null; how: RatingValue | null; canRate: boolean; review: Written | null; goals: GoalView[]; feedback: FeedbackItem[]; self: { what: string; how: string; on: string } | null; focus: Focus[]; upward: UpwardYear[] | null;
  last: { year: number; what: RatingValue; how: RatingValue; earlier: Ratings[]; manager: { what: string; how: string; by: string } | null; self: { what: string; how: string } | null } | null;
}
export interface Readout { year: number; years: number[]; on: string; what: RatingValue; how: RatingValue; review: { what: string; how: string; by: string }; strengths: { term: string; n: number }[]; focus: Focus[]; met: string[] }

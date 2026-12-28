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
  person: RosterRow; pronounced?: string;
  timeline?: TimelineItem[]; ratings?: Ratings[]; goals?: { id: number; year: number; text: string; source: string; status: string; latest: string | null }[];
  themes?: { term: string; kind: 'strength' | 'development'; n: number }[]; threads?: { term: string; status: string; opened: number; closed: number | null; reopened: number | null }[];
  pay?: { year: number; base: number; bonus: number; currency: string }[]; upward?: UpwardYear[];
  notes?: { id: number; text: string | null; author: string; role: string; on: string; edited: { by: string; on: string } | null; removed: boolean }[];
}

export interface SeasonPhase { id: string; name: string; opens: string; due: string; status: PhaseStatus; lens: string; gate?: { id: string; says: string; signedBy: Role; signed: { by: string; at: string } | null; left: string[]; mine: boolean } }
export interface SeasonView { id: string; name: string; accent: string; kind: SeasonConfig['kind']; owner: string; year: number; country: string | null; version: number; status: 'scheduled' | 'open' | 'closed'; phases: SeasonPhase[]; sentBack: { to: string; by: string; at: string }[]; canSendBack: boolean; canClose: boolean }
export interface SeasonAdmin { config: SeasonConfig; version: number }

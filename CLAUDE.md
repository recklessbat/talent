# Talent

Evidence in, evidence-backed decisions out. A talent application for a very large firm: goals, feedback, ratings, promotions and reviews in one place.

Read `docs/spec.md` before changing behavior. The look comes from `prototype/`, which is a design reference and not code to copy.

## Words

Use these in code and on screen: lens, season, phase, gate, thread, evidence, coverage, E360, Career, readout.

## Rules that never bend

1. Every read and write goes through the policy service. No screen or query checks permissions itself.
2. AI never sets a rating, ranks people, picks a successor or approves a promotion.
3. Every AI statement cites a source record, or it is not shown.
4. Every decision writes an audit event that cannot be edited.
5. Every list a user picks from is configuration, never code.
6. Made-up people only. No real names, no real data, and no mention of any real firm, in code, notes, commits or test data.

## How it is built

- TypeScript throughout, run directly by Node 22. No build step for the server.
- `packages/core`: access rules and season engine as plain functions. No database, no clock.
- `packages/db`: tables, the database's own access rules, the made-up firm.
- `apps/api`: Fastify. Handlers call `as(pool, { actor, purpose })` and never open a connection themselves.
- `apps/web`: React.
- `config/`: access rules, seasons, settings and lists. Change behavior here first.

## How a lens is put together

One file each: `apps/api/src/<lens>.ts`, its types in `contract.ts`, its screens in `apps/web/src/screens/`, its tables and rules in a migration, and its tests in `apps/api/test/`. Add the name to `BUILT` in `app.ts` when it works.

- Anything that needs more than one row to be right at once goes through a door: a database function such as `app.sign_ratings()` that checks who is asking again, then returns null or the reason it could not.
- A handler throws `Says('…')` for a reason a person can act on. Everything hidden or missing is `Missing`, and looks the same.
- Drafts come from a `DraftWriter` in `drafts.ts`: Claude in `claude.ts` when there is a key, labeled samples when there is not. It gets facts, returns text and the facts it used, and a draft that used none is not shown. Never call a model inside a database transaction. Raise `PROMPT` when you change what Claude is told.
- Tests never reach a real model. `apps/api/test/claude.ts` stands in for it.
- Employees read reviews. A draft never names who gave feedback and never repeats a private note.

## Two locks on every record

`decide()` in `packages/core/src/policy.ts` answers first, from `config/policy.json`. Row rules in `packages/db/migrations/002_access.sql` hold even if a query forgets to ask. The database is the outer limit; configuration can only narrow it. When you add a record type, add both, then add it to "the service and the database agree" in `packages/db/test/access.test.ts`.

Every row rule reads `coverage`, which holds who may look at whom. It is worked out by `app.rebuild()`, which must run after the reporting line changes. Never write to it.

If something has its own audience, give it its own table. Do not rely on leaving a column out.

Questions the spec leaves open, with the answer the code uses today, are in `docs/open-questions.md`. Add to it instead of guessing quietly.

## Done means

- `npm run check` and `npm run test:e2e` pass. `apps/api/test/year.test.ts` runs a whole year, so a change to a season shows up there.
- It works by keyboard and with a screen reader.
- You looked at it in a browser, at laptop and phone widths.
- Copy is plain: short sentences, no jargon, no reasons asked for.

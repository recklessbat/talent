# Talent

A talent application for a very large firm: goals, feedback, ratings, promotions and reviews in one place, where every decision can be traced to the evidence behind it.

Goals, Feedback, Calibrate, Promote and Evaluate all work, on a made-up firm that lives on 14 December 2026, when ratings, promotions and reviews are open together. Everyone in it is made up.

- **See the design:** [the clickable prototype](https://recklessbat.github.io/talent/)
- **Read what it does:** [docs/spec.md](docs/spec.md)

## Run it

You need Node 22.18 or later. Nothing else: the database runs inside the project folder.

```sh
npm install
npm start
```

The first start builds a made-up firm of 5,000 people, then opens at http://localhost:5173. Use the menu at the top right to see it as someone else. When a new version changes the tables, the settings or the people, the next start builds the firm again, so anything you typed is lost.

| Command | What it does |
| --- | --- |
| `npm start` | Database, server and screens together |
| `npm run seed -- --people=50000` | Rebuilds the firm at another size |
| `npm run claude` | Checks the Claude key with one made-up person |
| `npm run check` | Types, tests and a production build |
| `npm run test:e2e` | Clicks through it in a browser |

Set `DATABASE_URL` to use your own PostgreSQL 16 or later.

## Let Claude write the drafts

Without a key, drafts are samples: set sentences around real records, always labeled. To have Claude write them:

1. Copy `.env.example` to `.env`.
2. Put a key from the [Claude Console](https://platform.claude.com) after `ANTHROPIC_API_KEY=`. Git ignores this file.
3. Run `npm run claude` to check it. It shows what is sent, what comes back and how much it used, for one made-up person.
4. Run `npm start`.

Claude drafts reviews, promotion forms and points for the year-end conversation. It never rates, ranks or recommends anyone.

- **What is sent:** the goals, latest check-ins, focus areas and feedback shared with everyone, for one person and one year. The names of that person and of whoever gave the feedback are taken out first.
- **What is never sent:** ratings, pay, employee numbers, private notes and feedback that was not shared with everyone.
- **What to know:** another name that someone typed inside a goal or feedback is sent as written.
- **What comes back** is checked sentence by sentence. One that names no record, uses a number that is not in its record, names who gave feedback, or judges a rating or a promotion is dropped.
- **If Claude does not answer,** the manager gets a labeled sample.

Change the model in `drafting` in `config/settings.json`. To go through a firm's own gateway, set `ANTHROPIC_BASE_URL`. To go through Amazon Bedrock, Google Cloud or Microsoft Foundry, pass that client to `claudeWriter()` in `apps/api/src/main.ts`.

## A tour

| Who | Try this |
| --- | --- |
| David Okafor, leads 240 people | Home, then work down the list: answer a request, sign off ratings, approve 18 promotions, write a review |
| Priya Raman, his manager | Calibrate and Promote. Each waits for David first |
| Eleanor Whitfield, chief executive | Promote, then Managing Director numbers for every business |
| Grace Lin, HR partner | Eligibility in Promote, everyone's notes, and the gates in Seasons |
| Amanda Reyes, employee | Her self-evaluation, and her readout for 2025 |

## What is not real yet

- **Drafts are samples until you add a key.** The connection to Claude is tested against a stand-in, not yet with a real key.
- **Sign-in is a menu.** The server refuses to start in production until the firm's own sign-in is connected.
- **Nothing comes in or goes out.** People, jobs and pay come from the made-up firm. Approved promotions stop here.
- **The upward survey** shows its results. The form people fill in comes with the season that opens in September.

## What is in here

| Folder | What it holds |
| --- | --- |
| `config/` | Access rules, seasons, settings and lists. Most changes start here |
| `packages/core` | The access and season engines |
| `packages/db` | Tables, the database's own access rules, the made-up firm |
| `apps/api` | The server |
| `apps/web` | The screens |
| `prototype/` | The design reference |

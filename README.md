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
| `npm run check` | Types, tests and a production build |
| `npm run test:e2e` | Clicks through it in a browser |

Set `DATABASE_URL` to use your own PostgreSQL 16 or later.

## A tour

| Who | Try this |
| --- | --- |
| David Okafor, leads 240 people | Home, then work down the list: answer a request, sign off ratings, approve 18 promotions, write a review |
| Priya Raman, his manager | Calibrate and Promote. Each waits for David first |
| Eleanor Whitfield, chief executive | Promote, then Managing Director numbers for every business |
| Grace Lin, HR partner | Eligibility in Promote, everyone's notes, and the gates in Seasons |
| Amanda Reyes, employee | Her self-evaluation, and her readout for 2025 |

## What is not real yet

- **Drafts are samples.** Set sentences around real records, always labeled. No AI model is connected. `apps/api/src/drafts.ts` is where one goes.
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

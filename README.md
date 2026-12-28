# Talent

A talent application for a very large firm: goals, feedback, ratings, promotions and reviews in one place, where every decision can be traced to the evidence behind it.

This is early. The foundation is here, and the first lenses come next. Everyone in it is made up.

- **See the design:** [the clickable prototype](https://recklessbat.github.io/talent/)
- **Read what it does:** [docs/spec.md](docs/spec.md)

## Run it

You need Node 22.18 or later. Nothing else: the database runs inside the project folder.

```sh
npm install
npm start
```

The first start builds a made-up firm of 5,000 people, then opens at http://localhost:5173. Use the menu at the top right to see it as someone else.

| Command | What it does |
| --- | --- |
| `npm start` | Database, server and screens together |
| `npm run seed -- --people=50000` | Rebuilds the firm at another size |
| `npm run check` | Types, tests and a production build |
| `npm run test:e2e` | Clicks through it in a browser |

Set `DATABASE_URL` to use your own PostgreSQL 16 or later.

## What is in here

| Folder | What it holds |
| --- | --- |
| `config/` | Access rules, seasons, settings and lists. Most changes start here |
| `packages/core` | The access and season engines |
| `packages/db` | Tables, the database's own access rules, the made-up firm |
| `apps/api` | The server |
| `apps/web` | The screens |
| `prototype/` | The design reference |

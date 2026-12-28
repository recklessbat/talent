# Open questions

Building the foundation raised these. Each one has a working answer in the code, so nothing is blocked. Change the answer in the place named.

| Question | What the code does today | Where to change it |
| --- | --- | --- |
| Phases are described as one after another, but the calendar has them overlapping. Which wins? | Work can start on its date while the phase before is finishing. Gates are still signed in order. | `mayOverlap` in `config/seasons.json` |
| After a send-back, do later phases carry on? | No. They wait until the reopened phase is signed again. | `advance()` in `packages/core/src/season.ts` |
| Can an HR partner see records of their own managers? | No. Nobody has any special access to themselves or to anyone above them in their own line. | `app.rebuild_coverage()` |
| Two people lead one unit. Do they see each other's records? | No. Each sees everyone else in the unit. | `app.rebuild_coverage()` |
| Does HR see feedback a giver chose to share only with the employee? | No. | `feedback-coverage` in `config/policy.json` |
| Who can read the audit trail? It holds the wording of notes. | Auditors only. Not HR, not administrators. | `audit-read` in `config/policy.json` |
| "Unable to answer" can leave one upward question with fewer than three answers. | The minimum of three applies to each question, not only to the survey. | `app.upward()` |
| If everyone gives a manager the top score, the average reveals every answer. | It is shown. This needs a decision from HR policy. | `app.upward()` |
| Does a country have its own season, or only its own dates? | Its own season, with its own signatures. Germany can lock later than everyone else. | `variants` in `config/seasons.json` |
| Who may sign a gate for one country? | Any HR partner. Coverage is not checked yet. | `gate.sign` in `config/policy.json` |
| Can people see their own pay here? | No. Pay appears on the E360 only, which is for leaders and HR. | `pay-e360` in `config/policy.json` |
| Which countries hide leave and network suggestions? | Germany and France, as an example. Counsel decides. | `config/policy.json` |

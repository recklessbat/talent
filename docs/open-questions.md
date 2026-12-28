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
| Who signs off ratings, and in what order? | The leader of each unit, from the bottom up. A leader can sign once every unit below has. HR closes ratings after the last one. | `app.sign_ratings()` |
| Who can change a rating once a unit is signed off? | Only someone who leads a unit above it. A leader above can also send one unit back, and only that unit opens again. | `app.rating_free()`, `app.reopen_ratings()` |
| When does a rating look out of step with the evidence? | Four or more goals all met without a Standout, or a Standout with two or more behind. Three or more named strengths and nothing to develop, or the reverse. It counts goals and feedback shared with everyone, suggests no rating, and is off in Germany. | `looks()` in `apps/api/src/calibrate.ts` |
| Who approves a promotion? | The leader of every unit from the person's own up to their business. The operating committee then signs Managing Director numbers, as counts without names, and HR signs last. | `app.case_path()` |
| What happens to someone who was sent back and never returned, or has too few sponsors? | They are not promoted when HR signs, and appear under Considered before for the next year. | `app.settle_promotions()` |
| Can the manager who nominates someone also sponsor them? | No. The nominee's manager and whoever nominated them fill in the form and do not sponsor. Leaders further up can. | `app.sponsor_problem()` |
| Is someone told when their manager asks others for feedback about them? | No. They see any feedback that is shared with them, and not the request. | `feedback_request` rules in `005_feedback.sql` |
| Who can read a review that is not finished? | Only the manager writing it. If the manager changes part way through, the new one cannot open the old draft. | `review-author` in `config/policy.json` |
| Can a private note appear in a draft? | No. Drafts use goals, focus areas and feedback shared with everyone, and never name who gave feedback. Notes stay beside the box. | `apps/api/src/drafts.ts` |
| Which AI model writes drafts, and through whose account? | Claude Sonnet, once a key is added. Technology, legal and privacy decide which model, which account and how long the provider keeps anything. | `drafting` in `config/settings.json`, `claudeWriter()` in `apps/api/src/main.ts` |
| Can names inside the text of goals and feedback reach the model? | The person's name and the names of people whose feedback is used are removed. Any other name someone typed is sent as written. | `outgoing()` in `apps/api/src/claude.ts` |
| How long is a draft kept? | For good, readable only by the person it was written for. A draft is written again when its records change, and the old one stays. | `ai_draft` in `009_drafts.sql` |
| Can a manager change a review after submitting it? | Yes, until HR locks the year. It has to be submitted again. | `app.year_open()` |

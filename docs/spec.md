# Product spec

**Evidence in, evidence-backed decisions out.** One application where everyone at a very large firm can set goals and share feedback, where leaders make talent decisions, and where every decision can be traced to the evidence behind it.

The strengths and development list is in [taxonomy.md](taxonomy.md).

The [clickable prototype](https://recklessbat.github.io/talent/) shows the whole year, for a leader and an employee, using sample people.

## How it fits together

The application is one roster viewed through different lenses. Seasons switch lenses on and off, and every lens draws on the same shared components and the same policy engine.

*Diagram: One roster and one policy engine carry every lens (application structure · seasons to systems)*

Seasons · Decide which lens is live, which phase is open and who can act\
For everyone · Goals · Feedback · Evaluate and Career\
Roster lenses, for managers, leaders and HR · Explore · Calibrate · Promote · Succession · Plan (V2) · Optimize (V2) · The roster: filter, select, compare, act\
Shared components, built once · Compare · Notes · Visibility · Cascade · Threads · Network · Evidence · Approval\
Policy engine: role × coverage × jurisdiction, with a full audit trail · Data: what is shown or masked · Features: what can be done · AI: what it may read and suggest\
Connected systems · Oracle HCM · Compensation · Talent marketplace · Learning · dita · AI assistant

A new talent process should need a new lens and a season configuration, not a new application. That is why Plan and Optimize can follow in V2 without a rebuild.

## Who uses it

Four personas share one application. Role sets what a person can do; coverage sets whose data they can do it with.

| Persona | What they come to do | Whose data they see |
| --- | --- | --- |
| Employee | Set goals, log progress, give and ask for feedback, rate their manager, write a self-evaluation, steer their own career | Their own record, as written for them |
| Manager | Agree goals, hold check-ins, keep notes, rate and review their team, put people forward for promotion | Their reporting tree |
| Organizational leader | Prepare for meetings, run talent reviews, approve calibration and promotions, name successors | Their organization, including co-led units |
| HR business partner | Check eligibility, audit seasons for fairness, manage succession, advise leaders | Assigned business lines, regions, or both |

Every manager, leader and HR partner is also an employee, so each person has their own career view alongside the views their role gives them.

## Lenses

Each area of the application is one word. A lens is a saved configuration: which columns show, what sits in the top panel, and which edits are allowed.

| Lens | What it does | Who uses it | Open | Release |
| --- | --- | --- | --- | --- |
| Home | What needs you now, dita insights, and the year at a glance | Managers, leaders, HR | All year | V1.1 |
| Explore | Roster, filters, Compare and the E360 profile | Managers, leaders, HR | All year | V1.1 |
| Goals | Set and cascade goals, check in, review goals across a team, pin evidence | Everyone | All year | V1.1 |
| Feedback | Give, ask for and receive feedback, including upward feedback | Everyone | All year, with a campaign before year end | V1.1; upward in V1.3 |
| Career | See your own history, strengths, network and next steps | Everyone | All year | V1.1 |
| Promote | Nominate for a radar year, sponsor, review the slate, approve, sign Managing Director numbers | Managers, leaders, HR | March to January | Nominate in V1.2; approve in V1.3 |
| Calibrate | Set and calibrate What and How ratings | Managers, leaders, HR | Mid-year and year end | Mid-year in V1.2; final in V1.3 |
| Evaluate | Write self-evaluations and year-end reviews | Everyone | Year end | V1.4 |
| Close | Check eligibility, then sign off ratings, promotions and reviews | HR | March to January | Eligibility in V1.2; ratings and promotions in V1.3; reviews in V1.4 |
| Succession | Named positions, successors, readiness and gaps | Leaders, HR | Talent reviews | V1.2 |
| Plan | Multi-year workforce plans and targets | Leaders | Planning season | V2 |
| Optimize | Reduction planning with cascaded targets | Named leaders and HR only | By exception | V2 |

Every lens sits in one menu that stays in place as people move, scroll and open panels. A green dot marks a lens with a cycle open now. A lens whose cycle is not open yet, such as Calibrate in February, shows in gray italics with the month it opens. Succession and Plan stay out of the menu until they are built. A second menu, Talent year, opens any of the nine processes directly. A name always opens that person’s E360.

Goals, Feedback, Calibrate, Promote, Evaluate and Explore each switch between Your directs and Your organization for anyone who leads managers.

Explore, Calibrate and Evaluate stay separate on purpose. Explore shows the whole person. Calibrate compares people. Evaluate looks at one person and their evidence, with no spread on the page.

## The talent year

Nine processes run through the year. Final ratings come before review writing, so a review can focus on the person and the evidence.

*Chart: Ratings are settled before reviews are written (the talent year · 9 processes)*

Sample calendar. Administrators set the dates by year and country.\
1\. Goal setting\
2a. Feedback\
2b. Goal check-ins\
3\. Promotion nominations\
4\. Mid-year ratings\
5\. Upward feedback\
7\. Final ratings\
8\. Promotion review\
6\. Self-evaluations\
9\. Review writing

| Process | What happens | Where | How dita helps |
| --- | --- | --- | --- |
| 1. Goal setting | Firm, organization, team and role objectives flow into each person’s goals, along with feedback from earlier years | Goals | Drafts goals; flags objectives nobody carries |
| 2a. Feedback | Always open, from peers, colleagues, stakeholders and clients; anyone can give or ask | Feedback | Suggests who to ask, tidies wording, suggests strengths to tag |
| 2b. Goal check-ins | The manager or the employee adds written context to a goal at any time before reviews | Goals | Drafts a check-in from pinned evidence |
| 3. Promotion nominations | Managers nominate for this radar year or a later one through most of the year; sponsors confirm; HR checks each person is eligible | Explore, Promote, Close | Drafts the promotion form, suggests sponsors, and shows what the nominations do to the shape of the organization |
| 4. Mid-year ratings | First What and How ratings, adjustable through the first half of the year | Calibrate | Points out where evidence and rating disagree |
| 5. Upward feedback and reminders | Staff give feedback on their manager; everyone is reminded to ask for year-end feedback | Feedback | Finds people with thin feedback; turns responses into themes |
| 6. Self-evaluations | Employees write What and How, using feedback that was shared with them; these close before ratings do | Evaluate | Reminds people what they left out |
| 7. Final ratings | What and How are calibrated again, starting from mid-year; HR closes them | Calibrate, Close | Shows what moved since mid-year |
| 8. Promotion review | Leaders approve, the operating committee signs Managing Director numbers, HR signs off | Promote, Close | Models before and after; gathers evidence for each case |
| 9. Review writing | Managers write from all the evidence, including upward feedback themes for people who lead others; HR locks the year | Evaluate, Close | Summarizes, drafts, and checks each claim against evidence |

### Who can change a rating, and who can see it

| Moment | Who can change it | Who can see it |
| --- | --- | --- |
| Until HR closes final ratings | Managers and leaders, in Calibrate | Managers, their leaders and HR |
| While reviews are written | The manager, one person at a time, inside that person’s review | The same people; each change goes to the leader above and to HR |
| After HR locks the year | Nobody, without two approvals | The employee too, once their manager has talked with them |

No What or How rating appears on the page where an employee writes a self-evaluation, from this year or earlier ones. Nobody is asked for a reason when a rating changes.

### Approvals

Every approval shows what is changing before anyone confirms it, then takes one click.

| Pattern | Used for | What it shows |
| --- | --- | --- |
| Full page | Signing off ratings, approving promotions, signing Managing Director numbers, closing the year | Before and after, everyone affected with a decision for each, and who approves next |
| Pop-up | Submitting a review, agreeing goals, nominating, asking for feedback | The few facts being confirmed |

Decisions about an organization get a page. Decisions about one person get a pop-up. Each approval then leads straight to the next task.

## Seasons

A season is a sequence of phases with a gate between each one. Administrators configure it by season and by region, without engineering work.

*Diagram: Employees see ratings only after HR locks the year (year-end sequence · 6 steps, 5 gates)*

1\. Upward feedback and reminders · Staff rate their manager; everyone is reminded to ask for feedback\
2\. Self-evaluation · Employee writes What and How, and sees no ratings\
3\. Final ratings · Leaders calibrate What and How against 15 / 80 / 5\
4\. Promotion review · Leaders approve; the operating committee signs Managing Directors\
5\. Review writing · Manager writes from the evidence and can adjust that person’s rating\
6\. Conversation, then readout · Manager meets the employee first; then the readout opens\
Themes need three or more responses\
Employee sends it to the manager\
HR closes ratings\
HR signs off promotions\
HR locks the year\
Adjusted\
ratings go to\
leader and HR

Every season is built from the same settings:

- **Phases:** the order of steps, the roles that act in each, and the dates.
- **Gates:** what must be true before the next phase opens, and who signs.
- **Lens:** the columns, top panel and edits that apply while a phase is open.
- **Regional variants:** different dates, features or AI settings by country.
- **Close:** which reports, readouts and data handoffs run when the season ends.

Feedback season is the exception. It is a campaign that prompts people to give and ask for feedback, not a gate, because feedback stays open all year.

Closing the year-end season also locks ratings and starts the handoff to the compensation application. The season calendar is therefore a commitment to the compensation team, not only an internal schedule.

## Workflows

The What and How ratings and their open-text sections are fixed. Most other forms can gain structure.

| Area | Fixed today | What we add |
| --- | --- | --- |
| Ratings | What and How, each Standout, Achiever or Needs Improvement | Calibrated at mid-year and year end, before reviews are written |
| Reviews | Open text on What and on How, by employee and by manager | Evidence cards, links to last year’s development areas |
| Goals | Free-text objectives and check-ins, no weights | Categories, named partners, pinned evidence |
| Peer feedback | One text box; visible to the employee, the manager or both | Up to three strengths and three development areas |
| Upward feedback | Agree-to-disagree scales on manager skills, plus open text for strengths and development | Five set questions with “unable to answer”, scores by year, and timing that feeds the manager’s own evaluation |

### Explore

Explore is one roster that people shape for the question in front of them. Columns come in groups, and each person chooses which ones to show.

| Group | Columns |
| --- | --- |
| Employee | Employee ID, level, time in level, hire date, tenure |
| Organization | Org unit, with its parent |
| Manager hierarchy | Manager, manager’s level, reports (direct and total) |
| Location | City, country |
| Performance | Final What and How, upward score, year-end review status |
| Goals and feedback | Goals met, feedback received |
| Promotion | Radar year, earlier radar, next level, sponsors, promotion form, HR eligibility |

Each new lens adds its own group, so Succession columns arrive with Succession. Policy still applies: a column someone may not see is not offered.

A promotion radar filter finds people by radar year, people on no radar, and people who were on an earlier radar and were not promoted. A filter on a radar shows its column while it is on.

### Goals

1. Leaders set goals for their organization, starting from the firm’s goals and their own leader’s. For each one they choose which teams get it, and whether teams adapt it or carry it as written.
2. A pop-up shows how many goals each leader will receive. Cascading takes one click.
3. Everyone sees their own goals in one list. Each goal says where it came from: the firm, the organization, the manager or the person.
4. Either side adds a check-in to a goal through the year. They are encouraged, never required.
5. Beside each check-in, a manager can add a private note to the goal. The same pop-up lists every note on that person, for this goal or all of them. The employee sees check-ins and never sees notes, and the screen says so.
6. Managers and leaders review goals from a roster of their directs or their organization, with progress and the latest check-in for each person. An arrow beside the name, or Goals at the end of the row, opens every goal. The name opens the E360.
7. Goals carry a category and can name the partners and clients who matter. Either side pins evidence: an email, a Teams message, a document or a note. Nothing is scraped.

### Feedback

1. Give and Solicit are separate screens. Anyone can do either at any time, in the application, in the firm’s AI assistant or in Teams.
2. Giving is one text box plus optional picks: up to three strengths and three development areas, each with an “other” choice. A line above the box says exactly who will read it.
3. Soliciting asks who it is about, who to ask, and what would help most, and it can be tied to one or more goals. From the Feedback page it starts with yourself. From someone’s E360 or row it starts with them, and a manager can add others. The application suggests people named on goals, and anyone else can be added by name.
4. Leaders see how many pieces each person has received from colleagues, partners and clients, for their directs or their organization, and can filter to people with very little.
5. Upward feedback reaches a manager only once three or more people have responded, as scores and themes without names or quotes.

### Upward feedback

Once a year, in September and October, people answer five questions about their manager. Each answer runs from strongly disagree to strongly agree. “Unable to answer” is always a choice and stays out of the averages.

| Area | Question |
| --- | --- |
| Direction | My manager makes clear what matters most in my work. |
| Coaching | My manager gives me feedback that helps me improve. |
| Delegation | My manager trusts me to make decisions about my work. |
| Listening | I can disagree openly with my manager. |
| Leading change | My manager helps our team work well through change. |

Two open boxes follow, one for managerial strengths and one for managerial development areas. People write in their own words and can tag up to three terms from the taxonomy.

The results then appear wherever a manager is being looked at:

| Where | What it shows |
| --- | --- |
| Rosters | A dot beside anyone who leads people. Hovering shows direct reports and total organization |
| E360 | “Manager” with both numbers, and an Upward tab in Performance: the average for each question as horizontal bars, year by year, then strengths and development areas |
| Evaluate | The same bars for this year and the year before, beside the review being written |
| Feedback | The manager’s own results, and an overall score for each leader on their team |
| Promote | Direct and total reports on the roster, and the overall score when leaders compare candidates |

The manager, the leaders above them and HR see averages and themes, and the survey says so before anyone answers. Nobody sees names, quotes or a single person’s answers. A year with fewer than three responses stays hidden.

Administrators can change the questions. A changed question starts a new trend, so scores for different wording are never compared.

### Notes

Notes are private working memory for managers, leaders and HR. One list follows a person: Goals, the E360 and Evaluate all show the same notes.

1. Each note shows who wrote it, when, and the goal it is about, if there is one.
2. People see their own notes and any that others shared with them. HR partners see every note in their coverage. The employee never sees one.
3. The author or HR can edit or remove a note. Everyone else can only read it.
4. An edited note carries a flag from then on, with the date, and with HR’s name when HR made the change.
5. When HR edits or removes a note, the author is told. A removed note leaves one line for its author, without the words.
6. HR partners work from a Notes page, one person at a time, where they also see the wording before an edit.
7. The audit trail keeps every version. dita stops using a note once it is removed.

### Calibrate

1. Mid-year sets preliminary What and How ratings, which managers can adjust through the first half of the year.
2. Final ratings start from mid-year, and each one shows where it began. Self-evaluations are already in.
3. What and How each have their own dropdown. Leaders change one rating or many, and both spreads move by level, city or country.
4. dita lists the people whose evidence and rating disagree, in both directions.
5. The leader signs off on a full page that shows both spreads before and after, and every change. The leader above does the same.
6. HR closes ratings. From then on, a rating changes only inside a review, one person at a time.

### Evaluate

1. Employees write a self-evaluation on What and on How. They see their goals, what they pinned, and only the feedback that was shared with them. They never see a rating here.
2. The manager then writes one review at a time, with ratings already set. The page shows no spread, and the name links to the E360.
3. What and How each begin as an AI draft, labeled as one. It reads as a short narrative of the year: what the person’s goals added up to, the feedback along the way and the manager’s own notes, with each source listed below it. The manager keeps each draft or edits it. A review cannot be submitted until both are done, and the record shows which it was.
4. Under each box, dita points to something the draft leaves out, such as a goal that was met or a client’s comment, and adds it in one click.
5. Evidence sits in tabs. The first is an AI summary of the year against goals, last year and feedback.
6. Goals shows how many check-ins and pieces of feedback sit behind each goal. Each goal opens so they can be read.
7. Last year is laid out as a form: the What and How that were chosen, the ratings for up to four years before that, the manager’s evaluation in a box, then the self-evaluation in another.
8. For someone who leads people, a tab shows their team’s upward scores beside the year before, then managerial strengths and development areas.
9. Compensation, leave, promotion and succession status do not appear.
10. What and How stay as dropdowns, so a manager can adjust a rating if the evidence has changed. The leader above and HR see the change.
11. A pop-up confirms the review. dita then offers talking points for the year-end conversation.

### Promote

1. A manager puts someone on the radar for a chosen year. The radar stays open most of the year and covers several years ahead. Sponsors and the form can follow later.
2. Nobody drops out of sight. Each open radar year lists people considered before: on an earlier radar, then taken off, declined, not eligible or not promoted, with what happened. One click adds them to the new year, brings back their last form as a draft and asks their sponsors again.
3. The manager completes a short promotion form: why this person and why now, and what comes at the next level. dita can draft both from the evidence.
4. Every promotion needs three confirmed sponsors, and a switch adds more. The manager names them and how each one knows the nominee: client, partner, advisor or mentor, colleague, or other. A sponsor cannot be more junior than the nominee, cannot work for them, and cannot be the manager who nominates them and writes the form.
5. Each sponsor confirms the relationship, picks up to three strengths and three development areas, and confirms or declines. No reason is asked for a decline. The manager, reviewing leaders and HR can see it, and the nominee cannot.
6. The HR business partner marks each person eligible or not. The reason is optional and stays visible to HR only.
7. Leaders review one radar year at a time. Numbers at the top show the share of people below VP, at VP, at Executive Director and at Managing Director, before and after, with this year’s nominations beside last year’s. There is no target share, no pay is shown, and the numbers can be hidden.
8. Selecting one or more names opens a panel at the bottom with ratings, the case, sponsors and eligibility side by side. A dark heading says it is a comparison and names who is in it, and one button leads back to the slate. Nothing on it approves anyone; approvals have their own page. Taking someone out updates every number at once.
9. The leader approves on a full page: the organization before and after, who moves to each level, who approves next, and a roster of every candidate. A name opens the promotion form or the E360. The leader above does the same.
10. The roster shows three years of What and How, time at the firm and in level, location, direct and total reports, the manager and their level, the org unit, and confirmed sponsors. Leaders can select up to four people and compare them.
11. Each candidate has one decision: approve, send back or decline. Nobody is decided at the start. Leaders select all, or some, and decide together or one at a time. The slate cannot be approved until everyone has a decision, and every number follows as they go. Sending someone back returns the case to the manager who nominated them. No reason is asked for either.
12. Anyone approved with fewer than three confirmed sponsors goes through only once the third confirms.
13. The operating committee sees Managing Director numbers for every business and signs them off, or sends one business back.
14. HR signs off. Approved promotions go to Oracle, and managers tell people. Nobody is told they were nominated before then.

### Close

1. HR has one page with four sign-offs: eligibility, ratings, promotions and reviews.
2. Each one shows before and after, what dita checked for fairness and completeness, and what happens next.
3. Closing ratings starts review writing from a settled set.
4. Signing off promotions updates Oracle and tells managers.
5. Locking the year makes ratings and reviews final, lets conversations begin, and sends both to compensation.
6. HR sees every rating that changed while reviews were being written, before it locks.

### Succession

1. Start with the top four layers: the CEO, the operating committee, their direct reports and the layer below.
2. Each position has a governed title and a list of required skills. It can be filled, open, or under internal or external search.
3. Leaders and HR name internal or external successors with a readiness horizon: now, 1 to 2 years, or 3 or more years.
4. Each horizon lists the capabilities the person still needs.
5. Whoever names a successor chooses whether the person is told. If not, only the development need reaches their goals, never the role or the horizon.

## Three views of a person

The same data supports three different products. The employee’s view is written for the employee; it is not the leader’s view with fields hidden.

| View | Built for | What it shows | How it feels |
| --- | --- | --- | --- |
| E360 profile | Leaders and HR partners first, then managers | Performance and pay over time, career timeline, strengths and development threads, network, succession and promotion status | One page, visual, printable, each panel opens for detail |
| Career | The employee | Own goals and history, how feedback has changed, own network, matching roles and learning | Air traffic control for your own career |
| Season readout | The employee, at season close | Ratings in context, strengths others recognized, development areas to carry forward | A considered keepsake, not a grade |

The E360 is a one-page dashboard of five parts: profile, AI insights, performance, compensation and a scrolling timeline. The profile says whether the person is a manager, with direct and total reports. Performance switches between Ratings, Themes and Goals, plus Upward for anyone who leads people. Ratings and pay show the last five final years, and nothing still in progress. Expanding either one shows every year on record, as a chart and a table. This year’s draft appears only there, in gray italics. The Explore roster also shows final ratings only. Themes are strengths and development areas, linked to the feedback behind them. Goals show each goal and its check-ins, and a check-in can be added there. The timeline switches between career activity, each year’s development focus, and notes on that person: the viewer’s own and any shared with them. Every part opens into a detail panel. The timeline marks hire, transfers, location moves, promotions and leave. Each panel follows the viewer’s permissions, so two people can open the same profile and see different panels.

## Shared components

Eight components do most of the work. Each is built once and reused by every lens.

| Component | What it does | Where it is used |
| --- | --- | --- |
| Compare | Two to four people side by side, or an organization before and after a decision; always under its own heading, with one way out | Explore, Promote, Succession, Plan, Optimize |
| Notes | Private notes that record author, context, workflow and any goal they are about; managers, leaders and HR each have their own. Written anywhere, listed together | Goals, E360, Evaluate, Promote, Succession |
| Visibility | The author chooses who can see an item, within what policy allows | Feedback, Notes, Succession |
| Cascade | A target or request flows down the hierarchy, submissions roll back up for approval | Promote, Plan, Optimize |
| Threads | A development area followed across years: opened, evidenced, closed or reopened | E360, Goals, Evaluate, Career |
| Network | People connected on purpose, by naming each other on goals and feedback | Feedback, E360, Career, Succession |
| Evidence | Any item that supports a claim, linked to its source | Goals, Evaluate, Promote, Succession |
| Approval | Shows before and after, lists every change and names who approves next | Calibrate, Promote, Evaluate, Goals, Succession, Plan, Optimize |

Lists such as strengths, development areas, goal categories, note contexts and position skills are all configurable by administrators. Each has an owner, effective dates and a change history.

## Configuration

Administrators can change how the application works each year without an engineering release. Every setting has an owner, a start date and a history, so past seasons still read as they did at the time.

| What can change | Examples | Can vary by |
| --- | --- | --- |
| Lists | Strengths, development areas, goal categories, manager skills, position skills | Business, job family, level, country, year |
| Forms | Which fields show, which are required, how many picks are allowed, how many sponsors are needed, the upward feedback questions | Season, role, country |
| Seasons | Phases, gates, dates, who signs, what happens at close | Year, country |
| Lenses | Columns, top panel, allowed edits, accent color | Season, role |
| Ratings | Labels, target spread, the group size where the target applies | Year, business |
| Access | Who sees which data, features and AI | Role, coverage, country |
| AI | Which nudges run, what evidence they need, their wording | Season, country |

Two things stay fixed: the rules the AI follows and the audit trail. No administrator can switch either one off.

## Policy engine

One service answers every access question: who is asking, about which population, in which country, and for what purpose. It applies at three layers.

| Layer | What it decides | Example |
| --- | --- | --- |
| Data | Which fields are shown, masked or withheld | Eligibility reasons are visible to HR only |
| Features | Which workflows and actions exist for this person | Network suggestions are switched off in some countries |
| AI | What the model may read, how it may use it, and what it may suggest | A manager’s draft never draws on an HR partner’s note |

**Role** is employee, manager, organizational leader or HR business partner. **Coverage** follows the management hierarchy for managers, organizational units for leaders, and business lines or regions for HR partners. **Jurisdiction** can narrow either one, and always wins.

The AI inherits the access of the person it is helping. An HR partner sees every note type in their coverage area, so their AI summaries can draw on all of them.

Every decision writes an audit record: who acted, what they chose, when, and what information was in front of them at the time.

### Rules that shape the design

Two rules already affect how V1 is built. Counsel should confirm both, along with works council requirements by country.

- **EU AI Act.** AI used for performance evaluation and for promotion or termination decisions [is classed as high-risk](https://knowledge.dlapiper.com/dlapiperknowledge/globalemploymentlatestdevelopments/2026/The-Digital-AI-Omnibus-Proposed-deferral-of-high-risk-AI-obligations-under-the-AI-Act). Those obligations [now apply from 2 December 2027](https://obligara.com/news/2026-11-13-eu-ai-act-digital-omnibus-delay), and include logging, human oversight and technical documentation. Transparency duties were not delayed.
- **New York City Local Law 144.** A tool that substantially assists promotion decisions needs [an independent bias audit every year and advance notice to candidates](https://www.nyc.gov/assets/dca/downloads/pdf/about/DCWP-AEDT-FAQ.pdf). The safer design is AI that gathers and cites evidence, and never scores, ranks or recommends a person for promotion.

## AI

AI gathers, drafts and questions. People decide.

The AI mostly works in small pieces that people can use, edit or dismiss one at a time. The one full draft is the start of a year-end review, and a manager has to keep it or edit it before it counts.

| What the AI offers | Example |
| --- | --- |
| Evidence card | “Three clients praised Amanda’s preparation this year,” with links to each piece of feedback |
| Suggestion card | A single bullet the manager could add to the How section |
| Thread summary | “Amanda closed two development areas from last year. Stephen’s has been open for two years.” |
| Nudge | “This feedback points to concerns about team leadership. Does a Standout on How still fit?” |
| Draft | A labeled first narrative of What and How for each review; elsewhere, a draft only when someone asks |

**Nudges run both ways.** Strong evidence with an Achiever rating prompts the same question as weak evidence with a Standout. The manager can always override with one click, and the override is logged.

**Threads catch what people forget.** The AI points out new development areas, areas getting worse, and areas that were closed and have come back.

**dita sits on every screen.** It knows which lens is open and who is selected, so a leader can ask “how does this group compare with last year’s promotions?” without setting up the question. The firm’s AI assistant offers the simpler tasks in chat and in Teams: give feedback, request it, add a check-in, or save a note.

dita appears as a quiet icon that opens to “ask dita” on hover, and can be hidden on any screen. It can act as well as answer: filter the roster, open the right panel or draft a section. Its suggestions also appear inside each workflow, next to the decision they help with.

### Where models add the most

| Model | The question it answers | Where it shows |
| --- | --- | --- |
| Evidence and rating consistency | Do similar records get similar ratings, across managers and cities? | Calibrate |
| Organization shape | What does this slate do to the share at each level and to spans, now and in later years? | Promote |
| Feedback coverage | Who has too little feedback, or only one kind, before reviews start? | Feedback, Home |
| Goal alignment | Which firm objectives does nobody carry, and which goals cannot be measured? | Goals |
| Focus area threads | What has improved, stalled or come back across the years? | E360, Evaluate |
| Claim checking | Which statements in this review have no evidence behind them? | Evaluate |
| Wording fairness | Are some groups described by personality and others by results? | Evaluate, HR audit |

Each model is tested for bias before release and again each season. None of them scores or ranks people for promotion.

### Rules the AI follows

1. It never sets a rating, picks a successor or approves a promotion.
2. It never submits anything. What it drafts stays labeled as AI until a person keeps it or edits it, and the audit trail records which.
3. Every statement links to its source. If there is no source, it does not make the statement.
4. It reads only what the person asking is allowed to read.
5. It uses only emails and messages that someone chose to pin.
6. In Optimize, it analyzes scenarios and never suggests names.
7. Every card records what happened to it: used, edited or dismissed.

## Data and integrations

Oracle HCM remains the record of who works here and where. This application becomes the record of how people are doing and where they are headed.

| System | Direction | What moves |
| --- | --- | --- |
| Oracle HCM | In | People, hierarchy, jobs, levels, locations, hires, terminations, leave status |
| Oracle HCM | Out | Approved promotions and any transaction Oracle must complete |
| Compensation application | Out | Locked ratings and approved promotions, on the season close date |
| Compensation application | In | Pay history for the E360 profile |
| Talent marketplace | Both | Skills and career interests out, matching roles in |
| Learning | Both | Open development areas out, courses and completions in |
| dita | Both | Talent data out, answers in, on the same entitlements |
| AI assistant and Teams | Both | Feedback, requests, check-ins and notes |
| Current goals platform | In, once | Goals, owners, status and check-ins, at cut-over |

### Core records

| Record | Key fields | Notes |
| --- | --- | --- |
| Person | Job family, job group, level, unit, location, manager | From Oracle; history kept |
| Position | Title, layer, required skills, status, incumbent | Governed; layers 1 to 4 in V1 |
| List term | Label, definition, What or How, scope, owner, effective dates | Never deleted, only retired |
| Goal | Text, source, parent goal, category, year, partners, status | No weights |
| Check-in | Goal, author, text, date | Written by employee or manager |
| Feedback | Giver, subject, text, terms picked, visibility, requested by | Terms carry their What or How tag |
| Upward response | Five answers, open text, terms picked, question version, year | Released once three people respond |
| Note | Author, role, date, subject, linked goal, context, workflow, visibility, edited or removed by and when | One type for all note-takers; every version kept |
| Evidence | Source item, linked goal, thread or review, pinned by | Points to the source, never copies it |
| Thread | Term, status, opened in, closed in, evidence | Spans years |
| Rating | What, How, rater, season, status | Hidden from the employee until close |
| Review | What text, How text, author, evidence links, AI draft kept or edited | Self and manager versions |
| Promotion case | Person, radar year, case, next-level scope, form status, eligibility, and each leader’s decision: approve, send back or decline | One for each radar year, kept with its outcome; eligibility reason is HR only |
| Sponsorship | Promotion case, sponsor, relationship, strengths, development areas, answer | Never more junior than the nominee, never in their team, never their manager or whoever nominated them |
| Successor | Position, person or external, horizon, needs, disclosed or not | Confidential by default |
| Season | Phases, gates, dates, regional variants | Set by administrators |
| Audit event | Actor, action, time, information shown | Cannot be edited |

Position, level, city and cost are recorded the same way everywhere. That lets Plan read V1 data directly when it arrives.

## Experience principles

The application should feel calm, precise and satisfying to finish.

- **White space first.** One task per screen, one primary action, and detail only on request. No reasons to fill in and no step that could be skipped.
- **One word per area.** If a lens needs a second word, it is probably two lenses.
- **Decisions click into place.** Ratings, approvals and calibrations respond at once and show their effect.
- **Seasons have a color.** One quiet accent per season tells people where they are in the year.
- **Done feels done.** Submitting the last review closes the team view and marks the season complete.
- **Small moments of delight.** When the spread settles at 15 / 80 / 5, the bar settles too. Nothing louder than that.
- **No surprises about privacy.** Every text box says who will read it.
- **Under a minute to give feedback.** The easier it is, the more evidence every review has.

## Measures of success

The headline measure is **evidence coverage**: the share of claims in a year-end review that link to a source. It rises only when people take part, so it rewards the behavior everything else depends on.

| Measure | What we track |
| --- | --- |
| Participation | People giving feedback, goals with check-ins, upward responses, notes and pins used |
| Quality | Evidence coverage, ratings changed at calibration, ratings adjusted while writing, nudges overridden |
| Trust in AI | Cards used, edited or dismissed, and review drafts kept or edited; never the share of text the AI wrote |
| Usefulness | A short satisfaction score at the end of each season, by persona |
| Time on admin | Minutes per review and per feedback item; should fall |
| Time on strategy | Leader time in Compare, Succession and talent reviews; should hold or rise |

Time is split in two because less time in the application is not always good news. It could mean leaders have stopped engaging. Baselines and targets still need to be set.

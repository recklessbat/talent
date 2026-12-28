-- Every table the application needs. Anything with its own audience has its own table,
-- so a rule about who may see it can hide the row instead of trusting a query to leave out a column.
create extension if not exists btree_gist;
create schema app;

-- ---------- The firm ----------
create table org_unit (
  id int primary key, parent_id int references org_unit, name text not null,
  kind text not null check (kind in ('firm', 'business', 'group', 'unit')));
create table unit_closure (ancestor_id int not null references org_unit, unit_id int not null references org_unit, primary key (ancestor_id, unit_id));
create index on unit_closure (unit_id);

create table person (
  id int primary key, employee_no text not null unique, name text not null, email text not null unique,
  hired_on date not null, left_on date);

-- One row for every stretch of time in which nothing about the job changed. Rows are closed, never edited,
-- so the firm can be rebuilt as it was on any past date.
create table assignment (
  id bigint generated always as identity primary key,
  person_id int not null references person, during daterange not null,
  event text not null check (event in ('hire', 'promotion', 'transfer', 'new manager', 'move')),
  job text not null, job_family text not null, level text not null, unit_id int not null references org_unit,
  city text not null, country char(2) not null, manager_id int references person,
  check (manager_id is distinct from person_id),
  exclude using gist (person_id with =, during with &&));
create unique index assignment_now on assignment (person_id) where upper_inf(during);
create index on assignment (manager_id) where upper_inf(during);
create index on assignment (unit_id) where upper_inf(during);

create table unit_leader (unit_id int not null references org_unit, person_id int not null references person, during daterange not null, primary key (unit_id, person_id));
create index on unit_leader (person_id);

-- The reporting line today, with every level of it spelled out.
create table hierarchy (leader_id int not null references person, person_id int not null references person, depth int not null, primary key (leader_id, person_id));
create index on hierarchy (person_id);

-- Worked out from the tables around it, never edited: who may look at whom, and today's directory in one row each.
-- Every access rule reads `coverage`, so a check is one lookup at any size. See app.rebuild().
create table coverage (viewer_id int not null references person, person_id int not null references person, direct boolean not null, leads boolean not null, hr boolean not null, primary key (viewer_id, person_id), check (viewer_id <> person_id), check (leads or hr));
create index on coverage (person_id);
create table directory (
  person_id int primary key references person, no text not null, name text not null, job text not null, level text not null, rank int not null, unit_id int not null, unit text not null, parent text,
  manager_id int, manager text, city text not null, country char(2) not null, hired date not null, since date not null, since_why text not null, directs int not null, total int not null);
create index on directory (name, person_id);

create table role_grant (person_id int not null references person, role text not null check (role in ('hr', 'admin', 'committee', 'auditor')), primary key (person_id, role));
-- A unit, a country, or both. Both means only that unit in that country.
create table hr_coverage (
  id int generated always as identity primary key, hr_id int not null references person,
  unit_id int references org_unit, country char(2), check (unit_id is not null or country is not null));

-- ---------- Configuration: every row has an owner and dates ----------
create table policy_rule (id text primary key, rule jsonb not null, owner text not null, valid_from date not null, valid_to date);
create table setting (key text not null, value jsonb not null, says text not null, owner text not null, valid_from date not null, valid_to date, primary key (key, valid_from));
create table list_term (
  id int generated always as identity primary key, list text not null, label text not null, meaning text,
  section text check (section in ('What', 'How')), scope jsonb not null, category text,
  status text not null default 'active' check (status in ('draft', 'active', 'retired')),
  owner text not null, valid_from date not null, valid_to date, emphasis boolean not null default false,
  replaced_by int references list_term, unique (list, label, valid_from));
create table season_config (id text not null, config jsonb not null, owner text not null, version int not null, changed_by int references person, changed_at timestamptz not null default now(), primary key (id, version));
create table season (id text not null, year int not null, country char(2), state jsonb not null, version int not null default 1, unique nulls not distinct (id, year, country));

-- ---------- Goals ----------
create table objective (id int generated by default as identity primary key, unit_id int not null references org_unit, year int not null, text text not null, category text not null, parent_id int references objective, set_by int not null references person);
create table goal (
  id bigint generated by default as identity primary key, person_id int not null references person, year int not null, text text not null, category text not null,
  source text not null check (source in ('firm', 'organization', 'manager', 'self')), objective_id int references objective,
  status text not null check (status in ('Not started', 'On track', 'Behind', 'Met', 'Not met', 'Moved')));
create index on goal (person_id, year);
create table goal_partner (goal_id bigint not null references goal, person_id int references person, client text, check (num_nonnulls(person_id, client) = 1));
create index on goal_partner (goal_id);
create table check_in (id bigint generated always as identity primary key, goal_id bigint not null references goal, author_id int not null references person, on_date date not null, text text not null);
create index on check_in (goal_id);

-- ---------- Feedback ----------
create table feedback (
  id bigint generated by default as identity primary key, giver_id int not null references person, subject_id int not null references person,
  relationship text not null check (relationship in ('colleague', 'partner', 'client team')),
  given_on date not null, text text not null, visibility text not null check (visibility in ('employee', 'manager', 'both')),
  requested_by int references person, check (giver_id <> subject_id));
create index on feedback (subject_id, given_on);
create index on feedback (giver_id);
create table feedback_term (feedback_id bigint not null references feedback, term_id int not null references list_term, kind text not null check (kind in ('strength', 'development')), primary key (feedback_id, term_id, kind));

-- Who answered is kept apart from what they said, and nothing joins the two.
create table upward_question (id int primary key, version int not null, area text not null, says text not null, valid_from int not null, valid_to int);
create table upward_campaign (year int primary key, closed_on date);
create table upward_receipt (responder_id int not null references person, manager_id int not null references person, year int not null, primary key (responder_id, manager_id, year));
create table upward_response (id uuid primary key default gen_random_uuid(), manager_id int not null references person, year int not null references upward_campaign);
create index on upward_response (manager_id, year);
-- A null score means "unable to answer".
create table upward_answer (response_id uuid not null references upward_response, question_id int not null references upward_question, score smallint check (score between 1 and 5), primary key (response_id, question_id));
create table upward_term (response_id uuid not null references upward_response, term_id int not null references list_term, kind text not null check (kind in ('strength', 'development')), primary key (response_id, term_id, kind));

-- ---------- Notes ----------
create table note (
  id bigint generated by default as identity primary key, subject_id int not null references person, author_id int not null references person,
  author_role text not null check (author_role in ('manager', 'leader', 'hr')), written_on date not null, workflow text not null,
  goal_id bigint references goal, text text, shared_with int[] not null default '{}',
  edited_by int references person, edited_on date, removed_by int references person, removed_on date,
  check (subject_id <> author_id), check (not subject_id = any (shared_with)),
  check (author_role <> 'hr' or shared_with = '{}'), check ((removed_on is null) = (text is not null)));
create index on note (subject_id);
create index on note (author_id);
create table note_version (note_id bigint not null references note, version int not null, text text not null, changed_by int not null references person, changed_at timestamptz not null default now(), primary key (note_id, version));

-- ---------- Ratings, reviews, pay ----------
create table rating (
  person_id int not null references person, year int not null, round text not null check (round in ('mid', 'final')),
  what text check (what in ('Standout', 'Achiever', 'Needs Improvement')), how text check (how in ('Standout', 'Achiever', 'Needs Improvement')),
  rater_id int not null references person, state text not null check (state in ('open', 'closed', 'locked')), released_on date,
  primary key (person_id, year, round), check (num_nonnulls(what, how) > 0), check (num_nonnulls(what, how) = 2 or state <> 'locked'), check (released_on is null or state = 'locked'), check (rater_id <> person_id));
create table review (
  id bigint generated always as identity primary key, person_id int not null references person, year int not null, kind text not null check (kind in ('self', 'manager')),
  author_id int not null references person, what_text text not null, how_text text not null,
  what_draft text not null default 'written' check (what_draft in ('written', 'AI draft', 'kept', 'edited')),
  how_draft text not null default 'written' check (how_draft in ('written', 'AI draft', 'kept', 'edited')),
  submitted_on date, released_on date, unique (person_id, year, kind),
  check (submitted_on is null or (what_draft <> 'AI draft' and how_draft <> 'AI draft')));
create table pay (person_id int not null references person, year int not null, base int not null, bonus int not null, currency char(3) not null, primary key (person_id, year));
-- Dates only. The kind of leave is never stored here.
create table leave_period (person_id int not null references person, during daterange not null, primary key (person_id, during));

-- ---------- Focus areas and evidence ----------
create table thread (id bigint primary key, person_id int not null references person, term_id int not null references list_term, opened_year int not null, closed_year int, reopened_year int, status text not null check (status in ('open', 'closed', 'reopened')));
create index on thread (person_id);
create table evidence (
  id bigint generated always as identity primary key, person_id int not null references person, pinned_by int not null references person, pinned_on date not null,
  source text not null check (source in ('email', 'message', 'document', 'feedback', 'check-in')), source_ref text not null, excerpt text not null,
  goal_id bigint references goal, thread_id bigint references thread);

-- ---------- Promotion ----------
create table promotion_case (
  id int generated by default as identity primary key, person_id int not null references person, radar_year int not null, next_level text not null, nominated_by int not null references person,
  outcome text not null check (outcome in ('on the radar', 'promoted', 'taken off', 'declined', 'not eligible', 'not promoted')), unique (person_id, radar_year));
create table promotion_form (case_id int primary key references promotion_case, why text not null default '', next_scope text not null default '', status text not null check (status in ('not started', 'draft', 'complete')));
-- One decision per candidate and unit on the way up. It is a draft until the unit's leader approves the whole slate.
create table case_decision (case_id int not null references promotion_case, unit_id int not null references org_unit, leader_id int not null references person, decision text not null check (decision in ('approve', 'send back', 'decline')), signed_on date, primary key (case_id, unit_id));
create table sponsorship (
  case_id int not null references promotion_case, sponsor_id int not null references person,
  relationship text not null check (relationship in ('client', 'partner', 'advisor or mentor', 'colleague', 'other')),
  answer text not null default 'asked' check (answer in ('asked', 'confirmed', 'declined')), note text, primary key (case_id, sponsor_id));
create table eligibility (case_id int primary key references promotion_case, eligible boolean not null, set_by int not null references person);
create table eligibility_reason (case_id int primary key references promotion_case, reason text not null);

-- ---------- Succession ----------
create table position (id int primary key, title text not null, layer int not null check (layer between 1 and 4), unit_id int not null references org_unit, skills text[] not null, status text not null check (status in ('filled', 'open', 'internal search', 'external search')), incumbent_id int references person);
create table successor (
  id int primary key, position_id int not null references position, person_id int references person, external_name text,
  horizon text not null check (horizon in ('now', '1 to 2 years', '3 or more years')), needs text not null default '', named_by int not null references person, disclosed boolean not null default false,
  check (num_nonnulls(person_id, external_name) = 1));

-- ---------- What happened ----------
create table notice (id bigint generated always as identity primary key, person_id int not null references person, about_id int references person, says text not null, at timestamptz not null default now(), read_at timestamptz);
create index on notice (person_id) where read_at is null;
create table audit_event (
  id bigint generated always as identity primary key, at timestamptz not null default clock_timestamp(), actor_id int, action text not null, subject_id int,
  record text not null, before jsonb, after jsonb, shown jsonb, purpose text, via text not null default 'application');
create index on audit_event (subject_id, at);

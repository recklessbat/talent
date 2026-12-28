-- The second lock. The policy service decides first; these rules hold even if a query forgets to ask.
-- They are the outer limit: configuration in policy_rule can narrow what they allow, never widen it.

create function app.actor() returns int language sql stable parallel safe as $$ select nullif(current_setting('app.actor', true), '')::int $$;
create function app.purpose() returns text language sql stable parallel safe as $$ select coalesce(nullif(current_setting('app.purpose', true), ''), 'browse') $$;

-- The made-up firm lives on a fixed day. Real use leaves this unset.
create function app.today() returns date language sql stable parallel safe as $$ select coalesce(nullif(current_setting('app.today', true), '')::date, current_date) $$;
create function app.level_rank(l text) returns int language sql immutable as $$ select array_position(array['Analyst','Associate','Vice President','Executive Director','Managing Director'], l) $$;

-- Who may look at whom. Pass one person to work out only theirs.
--   direct: they report straight to the viewer.  leads: in the viewer's reporting line, or in a unit the viewer leads or co-leads.  hr: covered as an HR partner.
-- Never themselves, never anyone above them in their own line, and never the person who leads the same unit beside them.
create function app.rebuild_coverage(only_viewer int default null) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare one text := case when only_viewer is null then 'true' else format('viewer = %s', only_viewer) end;
begin
  execute format('delete from coverage where %s', case when only_viewer is null then 'true' else format('viewer_id = %s', only_viewer) end);
  execute format($q$
    insert into coverage
    select viewer, person, bool_or(direct), bool_or(leads), bool_or(hr) from (
      select * from (select leader_id as viewer, person_id as person, depth = 1 as direct, true as leads, false as hr from hierarchy) line where %1$s
      union all
      select * from (select l.person_id as viewer, a.person_id as person, false, true, false from unit_leader l join unit_closure c on c.ancestor_id = l.unit_id join assignment a on a.unit_id = c.unit_id and upper_inf(a.during)
        where upper_inf(l.during) and not exists (select 1 from unit_leader beside where beside.unit_id = l.unit_id and beside.person_id = a.person_id and upper_inf(beside.during))) unit where %1$s
      union all
      select * from (select h.hr_id as viewer, a.person_id as person, false, false, true from hr_coverage h join role_grant g on g.person_id = h.hr_id and g.role = 'hr' left join unit_closure c on c.ancestor_id = h.unit_id
        join assignment a on upper_inf(a.during) and (h.unit_id is null or a.unit_id = c.unit_id) and (h.country is null or a.country = h.country)) partner where %1$s
    ) x where viewer <> person and not exists (select 1 from hierarchy up where up.person_id = x.viewer and up.leader_id = x.person)
    group by viewer, person $q$, one);
end $$;

-- Run after the reporting line changes, such as at the end of the nightly feed.
create function app.rebuild() returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from hierarchy; delete from unit_closure; delete from directory;
  -- Fresh counts of each table as it fills. Without them the database guesses, and at full size the next step takes minutes instead of seconds.
  analyze assignment; analyze person; analyze org_unit; analyze unit_leader;
  insert into hierarchy
    with recursive up as (
      select manager_id as leader_id, person_id, 1 as depth from assignment where upper_inf(during) and manager_id is not null
      union all
      select a.manager_id, up.person_id, up.depth + 1 from up join assignment a on a.person_id = up.leader_id and upper_inf(a.during) where a.manager_id is not null and up.depth < 30)
    select leader_id, person_id, min(depth) from up group by 1, 2;
  insert into unit_closure
    with recursive t as (select id as ancestor_id, id as unit_id from org_unit union all select t.ancestor_id, u.id from t join org_unit u on u.parent_id = t.unit_id) select * from t;
  analyze hierarchy; analyze unit_closure;
  insert into directory
    select p.id, p.employee_no, p.name, a.job, a.level, app.level_rank(a.level), a.unit_id, u.name, up.name, a.manager_id, m.name, a.city, a.country, p.hired_on, coalesce(s.since, p.hired_on), coalesce(s.event, 'hire'), coalesce(n.directs, 0), coalesce(n.total, 0)
    from person p join assignment a on a.person_id = p.id and upper_inf(a.during) join org_unit u on u.id = a.unit_id left join org_unit up on up.id = u.parent_id left join person m on m.id = a.manager_id
      left join (select distinct on (person_id) person_id, lower(during) as since, event from assignment where event in ('promotion', 'hire') order by person_id, lower(during) desc) s on s.person_id = p.id
      left join (select leader_id, count(*) filter (where depth = 1) as directs, count(*) as total from hierarchy group by 1) n on n.leader_id = p.id
    where p.left_on is null;
  analyze directory;
  perform app.rebuild_coverage();
  analyze coverage;
end $$;

-- Taking away a role or a coverage area works at once, not at the next rebuild.
create function app.coverage_changed() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if session_user <> 'talent_app' and current_setting('app.loading', true) = 'yes' then return null; end if;
  if tg_op <> 'INSERT' then perform app.rebuild_coverage((to_jsonb(old)->>tg_argv[0])::int); end if;
  if tg_op <> 'DELETE' then perform app.rebuild_coverage((to_jsonb(new)->>tg_argv[0])::int); end if;
  return null;
end $$;
create trigger covers after insert or update or delete on hr_coverage for each row execute function app.coverage_changed('hr_id');
create trigger covers after insert or update or delete on role_grant for each row execute function app.coverage_changed('person_id');
create trigger covers after insert or update or delete on unit_leader for each row execute function app.coverage_changed('person_id');

create function app.holds(wanted text) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from role_grant where person_id = app.actor() and role = wanted) $$;

-- How the person asking stands to someone else.
create function app.standing(subject int) returns table (relations text[], roles text[], country text) language sql stable security definer set search_path = public, pg_temp as $$
  select case when subject is null then '{}' when subject = app.actor() then array['self'] else coalesce((select array_remove(array[
      case when c.direct then 'direct_manager' end, case when c.leads then 'leads' end, case when c.hr then 'hr' end], null) from coverage c where c.viewer_id = app.actor() and c.person_id = subject), '{}') end,
    array['employee'] || array_remove(array[
      case when exists (select 1 from hierarchy where leader_id = app.actor()) then 'manager' end,
      case when exists (select 1 from unit_leader where person_id = app.actor() and upper_inf(during)) then 'leader' end], null)
      || coalesce((select array_agg(role order by role) from role_grant where person_id = app.actor()), '{}'),
    (select d.country::text from directory d where d.person_id = subject)
$$;

-- Jurisdictions that hide leave. Read from configuration, so counsel can change it without a release.
create function app.hidden_in(wanted text) returns setof text language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_array_elements_text(rule->'countries') from policy_rule
  where rule->>'action' = wanted and rule->>'effect' = 'deny' and rule ? 'countries' and current_date >= valid_from and (valid_to is null or current_date <= valid_to) $$;

do $$ declare t text; begin
  foreach t in array array['org_unit','unit_closure','person','assignment','unit_leader','hierarchy','coverage','directory','role_grant','hr_coverage','policy_rule','setting','list_term','season_config','season','objective','goal','goal_partner','check_in',
    'feedback','feedback_term','upward_question','upward_campaign','upward_receipt','upward_response','upward_answer','upward_term','note','note_version','rating','review','pay','leave_period','thread','evidence',
    'promotion_case','promotion_form','case_decision','sponsorship','eligibility','eligibility_reason','position','successor','notice','audit_event']
  loop execute format('alter table %I enable row level security', t); end loop; end $$;

-- Open to everyone: the directory and the configuration.
create policy r on org_unit for select using (true);
create policy r on unit_closure for select using (true);
create policy r on person for select using (true);
create policy r on unit_leader for select using (true);
create policy r on hierarchy for select using (true);
create policy r on directory for select using (true);
create policy r on coverage for select using (viewer_id = app.actor());
create policy r on policy_rule for select using (true);
create policy r on setting for select using (true);
create policy r on list_term for select using (true);
create policy r on season_config for select using (true);
create policy r on season for select using (true);
create policy r on objective for select using (true);
create policy r on upward_question for select using (true);
create policy r on upward_campaign for select using (true);
create policy r on role_grant for select using (person_id = app.actor() or app.holds('admin'));
create policy r on hr_coverage for select using (hr_id = app.actor() or app.holds('admin'));

create policy r on assignment for select using (upper_inf(during) or person_id = app.actor() or exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = assignment.person_id));

create policy r on goal for select using (person_id = app.actor() or exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = goal.person_id));
create policy r on goal_partner for select using (exists (select 1 from goal g where g.id = goal_id));
create policy r on check_in for select using (exists (select 1 from goal g where g.id = goal_id));
create policy w on check_in for insert with check (author_id = app.actor() and exists (select 1 from goal g where g.id = goal_id and (g.person_id = app.actor() or exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = g.person_id and v.leads))));

create policy r on feedback for select using (
  case when app.purpose() = 'review_draft' then exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = feedback.subject_id and v.leads) and visibility = 'both'
  else giver_id = app.actor() or (subject_id = app.actor() and visibility in ('employee', 'both')) or (visibility in ('manager', 'both') and exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = feedback.subject_id)) end);
create policy r on feedback_term for select using (exists (select 1 from feedback f where f.id = feedback_id));
create policy r on upward_receipt for select using (responder_id = app.actor());
-- upward_response, upward_answer and upward_term have no policy at all: nobody reads them. See app.upward().

create policy r on note for select using (subject_id <> app.actor() and (author_id = app.actor() or app.actor() = any (shared_with) or exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = note.subject_id and v.hr)));
create policy w on note for insert with check (author_id = app.actor() and ((author_role = 'hr' and exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = note.subject_id and v.hr)) or (author_role <> 'hr' and exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = note.subject_id and v.leads))));
create policy u on note for update using (removed_on is null and subject_id <> app.actor() and (author_id = app.actor() or exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = note.subject_id and v.hr))) with check (subject_id <> app.actor());
create policy r on note_version for select using (exists (select 1 from note n where n.id = note_id and exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = n.subject_id and v.hr)));

-- Once a unit is signed off, its ratings hold still. Only someone who leads a unit above it can still change them.
create function app.rating_free(wanted int, wanted_year int, wanted_round text) returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  return not exists (select 1 from directory d join unit_closure c on c.unit_id = d.unit_id join rating_signoff s on s.unit_id = c.ancestor_id and s.year = wanted_year and s.round = wanted_round
    where d.person_id = wanted and not exists (select 1 from unit_closure up join unit_leader l on l.unit_id = up.ancestor_id and upper_inf(l.during) and l.person_id = app.actor() where up.unit_id = c.ancestor_id and up.ancestor_id <> up.unit_id));
end $$;
create policy r on rating for select using (exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = rating.person_id) or (person_id = app.actor() and released_on is not null and app.purpose() <> 'self_evaluation'));
create policy u on rating for update using (
  (state = 'open' and exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = rating.person_id and v.leads) and app.rating_free(person_id, year, round)) or (state = 'closed' and app.purpose() = 'review' and exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = rating.person_id and v.direct)))
  with check (rater_id = app.actor());
create policy r on review for select using (
  case kind when 'self' then person_id = app.actor() or (submitted_on is not null and exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = review.person_id))
  else author_id = app.actor() or (submitted_on is not null and exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = review.person_id)) or (person_id = app.actor() and released_on is not null) end);
create policy r on pay for select using (app.purpose() = 'e360' and exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = pay.person_id));
create policy r on leave_period for select using (app.purpose() = 'e360' and exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = leave_period.person_id)
  and not exists (select 1 from assignment a where a.person_id = leave_period.person_id and upper_inf(a.during) and a.country::text in (select app.hidden_in('leave.read'))));

create policy r on thread for select using (person_id = app.actor() or exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = thread.person_id));
create policy r on evidence for select using (person_id = app.actor() or pinned_by = app.actor() or exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = evidence.person_id));

-- A nominee never sees any of this. `covered` can never include the person asking.
create function app.sponsors(wanted int) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from sponsorship where case_id = wanted and sponsor_id = app.actor()) $$;
create policy r on promotion_case for select using (person_id <> app.actor() and (exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = promotion_case.person_id) or app.sponsors(id)));
create policy r on promotion_form for select using (exists (select 1 from promotion_case c where c.id = case_id and exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = c.person_id)));
create policy r on case_decision for select using (exists (select 1 from promotion_case c where c.id = case_id and exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = c.person_id)));
create policy r on sponsorship for select using (sponsor_id = app.actor() or exists (select 1 from promotion_case c where c.id = case_id and exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = c.person_id)));
create policy r on eligibility for select using (exists (select 1 from promotion_case c where c.id = case_id and exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = c.person_id)));
create policy r on eligibility_reason for select using (exists (select 1 from promotion_case c where c.id = case_id and exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = c.person_id and v.hr)));

create policy r on position for select using (app.holds('hr') or unit_id in (select c.unit_id from unit_leader l join unit_closure c on c.ancestor_id = l.unit_id where l.person_id = app.actor() and upper_inf(l.during)));
create policy r on successor for select using (
  case when person_id = app.actor() then disclosed else named_by = app.actor() or exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = successor.person_id and v.hr) end);

create policy r on notice for select using (person_id = app.actor());
create policy u on notice for update using (person_id = app.actor());
create policy r on audit_event for select using (app.holds('auditor'));

-- ---------- Upward feedback: the only way in ----------
-- No filters, on purpose. If scores could be cut two ways, subtracting one from the other could reveal a person.
-- The minimum applies to every question on its own, because "unable to answer" can leave one question with fewer answers than the survey.
create function app.upward(manager int) returns table (year int, shown boolean, question_id int, area text, average numeric, answered int, asked int)
language sql stable security definer set search_path = public, pg_temp as $$
  with least as (select greatest(3, coalesce((select (value)::text::int from setting where key = 'upwardMinimumResponses' and app.today() >= valid_from order by valid_from desc limit 1), 3)) as n),
  ok as (select manager = app.actor() or exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = manager) as yes),
  years as (select c.year, count(r.id)::int as n from upward_campaign c join upward_response r on r.year = c.year and r.manager_id = manager where c.closed_on is not null and c.closed_on < app.today() group by 1),
  scores as (select r.year, a.question_id, avg(a.score) as average, count(a.score) as n from upward_response r join upward_answer a on a.response_id = r.id where r.manager_id = manager group by 1, 2)
  select y.year, y.n >= least.n, q.id, q.area,
    case when y.n >= least.n and s.n >= least.n then round(s.average, 1) end,
    case when y.n >= least.n then y.n end,
    case when y.n >= least.n then (select d.directs from directory d where d.person_id = upward.manager) end
  from years y cross join least cross join ok
    join upward_question q on q.valid_from <= y.year and (q.valid_to is null or q.valid_to >= y.year)
    left join scores s on s.year = y.year and s.question_id = q.id
  where ok.yes order by y.year desc, q.id $$;
create function app.upward_themes(manager int) returns table (year int, kind text, label text)
language sql stable security definer set search_path = public, pg_temp as $$
  select r.year, t.kind, l.label from upward_response r join upward_term t on t.response_id = r.id join list_term l on l.id = t.term_id
  where r.manager_id = manager and (select bool_or(u.shown) from app.upward(manager) u where u.year = r.year)
  group by 1, 2, 3 having count(*) >= 3 order by 1 desc, 2, count(*) desc, 3 $$;

-- ---------- Audit: written by the database, changed by nobody ----------
create function app.audit(action text, subject int, record text, before jsonb, after jsonb) returns void language sql security definer set search_path = public, pg_temp as $$
  insert into audit_event (actor_id, action, subject_id, record, before, after, shown, purpose)
  values (app.actor(), action, subject, record, before, after, nullif(current_setting('app.shown', true), '')::jsonb, app.purpose()) $$;
create function app.never() returns trigger language plpgsql as $$ begin raise exception 'The audit trail cannot be changed'; end $$;
create trigger never before update or delete on audit_event for each row execute function app.never();
create trigger never_truncate before truncate on audit_event for each statement execute function app.never();

create function app.on_change() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end; o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end; j jsonb := coalesce(n, o); who int;
begin
  -- Only the loader may skip this, and it signs in as someone else. The application's own login never can.
  if session_user <> 'talent_app' and current_setting('app.loading', true) = 'yes' then return null; end if;
  who := coalesce(j->>'person_id', j->>'subject_id', (select c.person_id::text from promotion_case c where c.id = (j->>'case_id')::int))::int;
  perform app.audit(tg_table_name || '.' || lower(tg_op), who, coalesce(j->>'id', concat_ws('/', j->>'person_id', j->>'case_id', j->>'unit_id', j->>'sponsor_id', j->>'year', j->>'radar_year', j->>'round')), o, n);
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['rating','note','review','check_in','goal','feedback','promotion_case','promotion_form','case_decision','sponsorship','eligibility','eligibility_reason','successor','season','season_config','policy_rule','setting','role_grant','hr_coverage','list_term']
  loop execute format('create trigger audit after insert or update or delete on %I for each row execute function app.on_change()', t); end loop; end $$;

-- Every version of a note is kept, whoever changes it and however they do it.
create function app.keep_note() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' and new.text is not distinct from old.text and new.removed_on is not distinct from old.removed_on then return new; end if;
  if old.text is null then new.removed_by := null; new.removed_on := null; return new; end if; -- Undo, through app.restore_note only
  if (new.subject_id, new.author_id, new.author_role, new.written_on) is distinct from (old.subject_id, old.author_id, old.author_role, old.written_on) then raise exception 'Who wrote a note, when and about whom cannot change'; end if;
  insert into note_version (note_id, version, text, changed_by) select old.id, 1 + count(*), old.text, app.actor() from note_version where note_id = old.id;
  if new.text is null then new.removed_by := app.actor(); new.removed_on := app.today(); else new.edited_by := app.actor(); new.edited_on := app.today(); end if;
  if app.actor() <> old.author_id then
    insert into notice (person_id, about_id, says) values (old.author_id, old.subject_id, case when new.text is null then 'HR removed a note you wrote' else 'HR edited a note you wrote' end);
  end if;
  return new;
end $$;
create trigger keep before update on note for each row execute function app.keep_note();

-- After HR closes ratings, the leader above and HR hear about every change.
create function app.tell_rating() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if old.state = 'closed' and new.state = 'closed' and (new.what, new.how) is distinct from (old.what, old.how) then
    insert into notice (person_id, about_id, says)
      select h.leader_id, new.person_id, 'A rating changed while a review was being written' from hierarchy h where h.person_id = new.person_id and h.depth = 2
      union select v.viewer_id, new.person_id, 'A rating changed while a review was being written' from coverage v where v.person_id = new.person_id and v.hr;
  end if;
  return null;
end $$;
create trigger tell after update on rating for each row execute function app.tell_rating();

-- A sponsor is never more junior than the nominee, never works for them, and is never the manager who puts them forward and writes the form.
create function app.sponsor_problem(nominee int, sponsor int, nominator int) returns text language sql stable security definer set search_path = public, pg_temp as $$
  select case when sponsor = nominee then 'Nobody can sponsor themselves'
    when sponsor = nominator then 'Whoever nominates someone cannot also sponsor them'
    when exists (select 1 from assignment where person_id = nominee and upper_inf(during) and manager_id = sponsor) then 'Their own manager cannot sponsor them'
    when exists (select 1 from hierarchy where leader_id = nominee and person_id = sponsor) then 'A sponsor cannot work for the nominee'
    when (select app.level_rank(s.level) < app.level_rank(n.level) from assignment s, assignment n where s.person_id = sponsor and upper_inf(s.during) and n.person_id = nominee and upper_inf(n.during)) then 'A sponsor cannot be more junior than the nominee' end $$;
create function app.check_sponsor() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare why text := (select app.sponsor_problem(c.person_id, new.sponsor_id, c.nominated_by) from promotion_case c where c.id = new.case_id);
begin
  if why is not null then raise exception '%', why; end if;
  return new;
end $$;
create trigger check_sponsor before insert or update on sponsorship for each row execute function app.check_sponsor();

-- ---------- What the application's own login may do ----------
revoke all on schema public from public;
grant usage on schema public, app to talent_app;
grant select on all tables in schema public to talent_app;
grant insert (goal_id, author_id, on_date, text) on check_in to talent_app;
grant insert (subject_id, author_id, author_role, written_on, workflow, goal_id, text, shared_with), update (text) on note to talent_app;
grant update (what, how, rater_id) on rating to talent_app;
grant update (read_at) on notice to talent_app;
revoke execute on all functions in schema app from public;
grant execute on function app.actor, app.purpose, app.today, app.holds, app.standing, app.hidden_in, app.sponsors, app.upward, app.upward_themes, app.audit, app.level_rank, app.sponsor_problem to talent_app;

-- Seasons move only through this door. It checks the role again, and that nobody else moved the season first.
create function app.move_season(wanted_id text, wanted_year int, wanted_country char(2), was int, next jsonb) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not (app.holds('hr') or app.holds('committee') or app.holds('admin') or exists (select 1 from unit_leader where person_id = app.actor())) then raise exception 'Not allowed'; end if;
  update season set state = next, version = version + 1 where id = wanted_id and year = wanted_year and country is not distinct from wanted_country and version = was;
  return found;
end $$;
create function app.save_season_config(wanted_id text, next jsonb, was int) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not app.holds('admin') then raise exception 'Not allowed'; end if;
  if (select max(version) from season_config where id = wanted_id) is distinct from was then return false; end if;
  insert into season_config (id, config, owner, version, changed_by) values (wanted_id, next, next->>'owner', was + 1, app.actor());
  return true;
end $$;
revoke execute on function app.move_season, app.save_season_config from public;
grant execute on function app.move_season, app.save_season_config to talent_app;

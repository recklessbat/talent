-- The second lock. The policy service decides first; these rules hold even if a query forgets to ask.
-- They are the outer limit: configuration in policy_rule can narrow what they allow, never widen it.

create function app.actor() returns int language sql stable parallel safe as $$ select nullif(current_setting('app.actor', true), '')::int $$;
create function app.purpose() returns text language sql stable parallel safe as $$ select coalesce(nullif(current_setting('app.purpose', true), ''), 'browse') $$;

create function app.rebuild() returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from hierarchy; delete from unit_closure;
  insert into hierarchy
    with recursive up as (
      select manager_id as leader_id, person_id, 1 as depth from assignment where upper_inf(during) and manager_id is not null
      union all
      select a.manager_id, up.person_id, up.depth + 1 from up join assignment a on a.person_id = up.leader_id and upper_inf(a.during) where a.manager_id is not null and up.depth < 30)
    select leader_id, person_id, min(depth) from up group by 1, 2;
  insert into unit_closure
    with recursive t as (select id as ancestor_id, id as unit_id from org_unit union all select t.ancestor_id, u.id from t join org_unit u on u.parent_id = t.unit_id) select * from t;
end $$;

-- Everyone the person leads: their reporting line, and the units they lead or co-lead.
-- Never themselves, never anyone above them, and never someone who leads the same unit beside them.
create function app.led() returns setof int language sql stable security definer set search_path = public, pg_temp rows 500 as $$
  with mine as (select unit_id from unit_leader where person_id = app.actor() and upper_inf(during)),
  units as (select distinct c.unit_id from unit_closure c join mine on mine.unit_id = c.ancestor_id)
  (select person_id from hierarchy where leader_id = app.actor()
   union
   select a.person_id from assignment a join units using (unit_id) where upper_inf(a.during))
  except (
    select app.actor()
    union select leader_id from hierarchy where person_id = app.actor()
    union select l.person_id from unit_leader l join mine using (unit_id) where upper_inf(l.during))
$$;

-- Everyone an HR partner covers. Never themselves, and never anyone in their own line above them.
create function app.hr() returns setof int language sql stable security definer set search_path = public, pg_temp rows 2000 as $$
  select a.person_id from hr_coverage h
    left join unit_closure c on c.ancestor_id = h.unit_id
    join assignment a on upper_inf(a.during) and (h.unit_id is null or a.unit_id = c.unit_id) and (h.country is null or a.country = h.country)
    where h.hr_id = app.actor() and exists (select 1 from role_grant g where g.person_id = app.actor() and g.role = 'hr')
  except (select app.actor() union select leader_id from hierarchy where person_id = app.actor())
$$;
create function app.directs() returns setof int language sql stable security definer set search_path = public, pg_temp as $$
  select person_id from hierarchy where leader_id = app.actor() and depth = 1 $$;
create function app.covered() returns setof int language sql stable security definer set search_path = public, pg_temp rows 2000 as $$
  select app.led() union select app.hr() $$;
create function app.holds(wanted text) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from role_grant where person_id = app.actor() and role = wanted) $$;

-- How the person asking stands to someone else.
create function app.standing(subject int) returns table (relations text[], roles text[], country text) language sql stable security definer set search_path = public, pg_temp as $$
  select case when subject is null then '{}' when subject = app.actor() then array['self'] else array_remove(array[
      case when subject in (select app.directs()) then 'direct_manager' end,
      case when subject in (select app.led()) then 'leads' end,
      case when subject in (select app.hr()) then 'hr' end], null) end,
    array['employee'] || array_remove(array[
      case when exists (select 1 from hierarchy where leader_id = app.actor()) then 'manager' end,
      case when exists (select 1 from unit_leader where person_id = app.actor() and upper_inf(during)) then 'leader' end], null)
      || coalesce((select array_agg(role) from role_grant where person_id = app.actor()), '{}'),
    (select a.country::text from assignment a where a.person_id = subject and upper_inf(a.during))
$$;

-- Jurisdictions that hide leave. Read from configuration, so counsel can change it without a release.
create function app.hidden_in(wanted text) returns setof text language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_array_elements_text(rule->'countries') from policy_rule
  where rule->>'action' = wanted and rule->>'effect' = 'deny' and rule ? 'countries' and current_date >= valid_from and (valid_to is null or current_date <= valid_to) $$;

do $$ declare t text; begin
  foreach t in array array['org_unit','unit_closure','person','assignment','unit_leader','hierarchy','role_grant','hr_coverage','policy_rule','setting','list_term','season_config','season','objective','goal','goal_partner','check_in',
    'feedback','feedback_term','upward_question','upward_campaign','upward_receipt','upward_response','upward_answer','upward_term','note','note_version','rating','review','pay','leave_period','thread','evidence',
    'promotion_case','promotion_form','case_decision','sponsorship','eligibility','eligibility_reason','position','successor','notice','audit_event']
  loop execute format('alter table %I enable row level security', t); end loop; end $$;

-- Open to everyone: the directory and the configuration.
create policy r on org_unit for select using (true);
create policy r on unit_closure for select using (true);
create policy r on person for select using (true);
create policy r on unit_leader for select using (true);
create policy r on hierarchy for select using (true);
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

create policy r on assignment for select using (upper_inf(during) or person_id = app.actor() or person_id in (select app.covered()));

create policy r on goal for select using (person_id = app.actor() or person_id in (select app.covered()));
create policy r on goal_partner for select using (exists (select 1 from goal g where g.id = goal_id));
create policy r on check_in for select using (exists (select 1 from goal g where g.id = goal_id));
create policy w on check_in for insert with check (author_id = app.actor() and exists (select 1 from goal g where g.id = goal_id and (g.person_id = app.actor() or g.person_id in (select app.led()))));

create policy r on feedback for select using (
  case when app.purpose() = 'review_draft' then subject_id in (select app.led()) and visibility = 'both'
  else giver_id = app.actor() or (subject_id = app.actor() and visibility in ('employee', 'both')) or (visibility in ('manager', 'both') and subject_id in (select app.covered())) end);
create policy r on feedback_term for select using (exists (select 1 from feedback f where f.id = feedback_id));
create policy r on upward_receipt for select using (responder_id = app.actor());
-- upward_response, upward_answer and upward_term have no policy at all: nobody reads them. See app.upward().

create policy r on note for select using (subject_id <> app.actor() and (author_id = app.actor() or app.actor() = any (shared_with) or subject_id in (select app.hr())));
create policy w on note for insert with check (author_id = app.actor() and ((author_role = 'hr' and subject_id in (select app.hr())) or (author_role <> 'hr' and subject_id in (select app.led()))));
create policy u on note for update using (removed_on is null and subject_id <> app.actor() and (author_id = app.actor() or subject_id in (select app.hr()))) with check (subject_id <> app.actor());
create policy r on note_version for select using (exists (select 1 from note n where n.id = note_id and n.subject_id in (select app.hr())));

create policy r on rating for select using (person_id in (select app.covered()) or (person_id = app.actor() and released_on is not null and app.purpose() <> 'self_evaluation'));
create policy u on rating for update using (
  (state = 'open' and person_id in (select app.led())) or (state = 'closed' and app.purpose() = 'review' and person_id in (select app.directs())))
  with check (rater_id = app.actor());
create policy r on review for select using (
  case kind when 'self' then person_id = app.actor() or (submitted_on is not null and person_id in (select app.covered()))
  else person_id in (select app.covered()) or (person_id = app.actor() and released_on is not null) end);
create policy r on pay for select using (app.purpose() = 'e360' and person_id in (select app.covered()));
create policy r on leave_period for select using (app.purpose() = 'e360' and person_id in (select app.covered())
  and not exists (select 1 from assignment a where a.person_id = leave_period.person_id and upper_inf(a.during) and a.country::text in (select app.hidden_in('leave.read'))));

create policy r on thread for select using (person_id = app.actor() or person_id in (select app.covered()));
create policy r on evidence for select using (person_id = app.actor() or pinned_by = app.actor() or person_id in (select app.covered()));

-- A nominee never sees any of this. `covered` can never include the person asking.
create function app.sponsors(wanted int) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from sponsorship where case_id = wanted and sponsor_id = app.actor()) $$;
create policy r on promotion_case for select using (person_id <> app.actor() and (person_id in (select app.covered()) or app.sponsors(id)));
create policy r on promotion_form for select using (exists (select 1 from promotion_case c where c.id = case_id and c.person_id in (select app.covered())));
create policy r on case_decision for select using (exists (select 1 from promotion_case c where c.id = case_id and c.person_id in (select app.covered())));
create policy r on sponsorship for select using (sponsor_id = app.actor() or exists (select 1 from promotion_case c where c.id = case_id and c.person_id in (select app.covered())));
create policy r on eligibility for select using (exists (select 1 from promotion_case c where c.id = case_id and c.person_id in (select app.covered())));
create policy r on eligibility_reason for select using (exists (select 1 from promotion_case c where c.id = case_id and c.person_id in (select app.hr())));

create policy r on position for select using (app.holds('hr') or unit_id in (select c.unit_id from unit_leader l join unit_closure c on c.ancestor_id = l.unit_id where l.person_id = app.actor() and upper_inf(l.during)));
create policy r on successor for select using (
  case when person_id = app.actor() then disclosed else named_by = app.actor() or person_id in (select app.hr()) end);

create policy r on notice for select using (person_id = app.actor());
create policy u on notice for update using (person_id = app.actor());
create policy r on audit_event for select using (app.holds('auditor'));

-- ---------- Upward feedback: the only way in ----------
-- No filters, on purpose. If scores could be cut two ways, subtracting one from the other could reveal a person.
-- The minimum applies to every question on its own, because "unable to answer" can leave one question with fewer answers than the survey.
create function app.upward(manager int) returns table (year int, shown boolean, question_id int, area text, average numeric, answered int, asked int)
language sql stable security definer set search_path = public, pg_temp as $$
  with least as (select greatest(3, coalesce((select (value)::text::int from setting where key = 'upwardMinimumResponses' and current_date >= valid_from order by valid_from desc limit 1), 3)) as n),
  ok as (select manager = app.actor() or manager in (select app.covered()) as yes),
  years as (select c.year, count(r.id)::int as n from upward_campaign c join upward_response r on r.year = c.year and r.manager_id = manager where c.closed_on is not null and c.closed_on < current_date group by 1),
  scores as (select r.year, a.question_id, avg(a.score) as average, count(a.score) as n from upward_response r join upward_answer a on a.response_id = r.id where r.manager_id = manager group by 1, 2)
  select y.year, y.n >= least.n, q.id, q.area,
    case when y.n >= least.n and s.n >= least.n then round(s.average, 1) end,
    case when y.n >= least.n then y.n end,
    case when y.n >= least.n then (select count(*)::int from hierarchy h where h.leader_id = manager and h.depth = 1) end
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
  perform app.audit(tg_table_name || '.' || lower(tg_op), who, coalesce(j->>'id', concat_ws('/', j->>'person_id', j->>'case_id', j->>'year', j->>'round')), o, n);
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['rating','note','review','check_in','goal','feedback','promotion_case','promotion_form','case_decision','sponsorship','eligibility','eligibility_reason','successor','season','season_config','policy_rule','setting','role_grant','hr_coverage','list_term']
  loop execute format('create trigger audit after insert or update or delete on %I for each row execute function app.on_change()', t); end loop; end $$;

-- Every version of a note is kept, whoever changes it and however they do it.
create function app.keep_note() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' and new.text is not distinct from old.text and new.removed_on is not distinct from old.removed_on then return new; end if;
  if (new.subject_id, new.author_id, new.author_role, new.written_on) is distinct from (old.subject_id, old.author_id, old.author_role, old.written_on) then raise exception 'Who wrote a note, when and about whom cannot change'; end if;
  insert into note_version (note_id, version, text, changed_by) select old.id, 1 + count(*), old.text, app.actor() from note_version where note_id = old.id;
  if new.text is null then new.removed_by := app.actor(); new.removed_on := current_date; else new.edited_by := app.actor(); new.edited_on := current_date; end if;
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
      union select c.hr_id, new.person_id, 'A rating changed while a review was being written' from hr_coverage c join assignment a on a.person_id = new.person_id and upper_inf(a.during)
        where (c.unit_id is null or exists (select 1 from unit_closure u where u.ancestor_id = c.unit_id and u.unit_id = a.unit_id)) and (c.country is null or c.country = a.country) and c.hr_id <> new.person_id;
  end if;
  return null;
end $$;
create trigger tell after update on rating for each row execute function app.tell_rating();

-- A sponsor is never more junior than the nominee, and never works for them.
create function app.level_rank(l text) returns int language sql immutable as $$ select array_position(array['Analyst','Associate','Vice President','Executive Director','Managing Director'], l) $$;
create function app.check_sponsor() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare nominee int := (select person_id from promotion_case where id = new.case_id);
begin
  if new.sponsor_id = nominee then raise exception 'Nobody can sponsor themselves'; end if;
  if exists (select 1 from hierarchy where leader_id = nominee and person_id = new.sponsor_id) then raise exception 'A sponsor cannot work for the nominee'; end if;
  if (select app.level_rank(s.level) < app.level_rank(n.level) from assignment s, assignment n where s.person_id = new.sponsor_id and upper_inf(s.during) and n.person_id = nominee and upper_inf(n.during))
    then raise exception 'A sponsor cannot be more junior than the nominee'; end if;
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
grant execute on function app.actor, app.purpose, app.led, app.hr, app.directs, app.covered, app.holds, app.standing, app.hidden_in, app.sponsors, app.upward, app.upward_themes, app.audit, app.level_rank to talent_app;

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

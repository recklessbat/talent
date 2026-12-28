-- A rating's state follows its season. Nobody sets it by hand, so a gate and the records behind it can never disagree.
create function app.follows(wanted_id text, wanted_year int, wanted_country char(2)) returns setof int language sql stable security definer set search_path = public, pg_temp rows 100000 as $$
  -- Everyone a season applies to: people in its country, or for the usual one (null), everyone whose country has no season of its own.
  select d.person_id from directory d where case when wanted_country is not null then d.country = wanted_country
    else d.country not in (select s.country from season s where s.id = wanted_id and s.year = wanted_year and s.country is not null) end $$;

create function app.sync_ratings() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare signed jsonb := jsonb_path_query_array(new.state, '$.signed[*].gate'); want text;
begin
  if new.id = 'year-end' then
    want := case when signed ? 'year-locked' then 'locked' when signed ? 'ratings-closed' then 'closed' else 'open' end;
    update rating set state = want where year = new.year and round = 'final' and state <> want and person_id in (select app.follows(new.id, new.year, new.country));
  elsif new.id = 'mid-year' then
    want := case when signed ? 'mid-closed' then 'closed' else 'open' end;
    update rating set state = want where year = new.year and round = 'mid' and state in ('open', 'closed') and state <> want and person_id in (select app.follows(new.id, new.year, new.country));
    -- Final ratings start from mid-year.
    if want = 'closed' then
      insert into rating (person_id, year, round, what, how, rater_id, state) select r.person_id, r.year, 'final', r.what, r.how, r.rater_id, 'open' from rating r
        where r.year = new.year and r.round = 'mid' and r.person_id in (select app.follows(new.id, new.year, new.country)) on conflict do nothing;
    end if;
  end if;
  return null;
end $$;
create trigger sync after update of state on season for each row execute function app.sync_ratings();

-- What a gate needs to know, counted across everyone the season applies to. Counts only, and only for people who can sign.
create index on review (year, kind) include (person_id) where submitted_on is not null;
create index on rating (year, round) include (person_id);
create function app.season_facts(wanted_id text, wanted_year int, wanted_country char(2)) returns jsonb language plpgsql stable security definer set search_path = public, pg_temp set work_mem = '64MB' as $$
declare out jsonb;
begin
  if not (app.holds('hr') or app.holds('committee') or app.holds('admin')) then return '{}'; end if;
  -- Count what is done and take it from the total. Each person has at most one of each, so this is exact, and quick at any size.
  with who as materialized (select f as person_id from app.follows(wanted_id, wanted_year, wanted_country) f),
  everyone as (select count(*) as n from who join directory d using (person_id) where d.manager_id is not null)
  select jsonb_strip_nulls(jsonb_build_object(
    'Everyone has a What and a How', case when wanted_id in ('mid-year', 'year-end') then (select n from everyone) - (select count(*) from rating r join who using (person_id) where r.year = wanted_year and r.what is not null and r.how is not null and r.round = case wanted_id when 'mid-year' then 'mid' else 'final' end) end,
    'Every leader has signed off', case when wanted_id = 'year-end' then (select count(distinct c.ancestor_id) from (select distinct d.unit_id from who join directory d using (person_id)) u join unit_closure c using (unit_id)
      where exists (select 1 from unit_leader l where l.unit_id = c.ancestor_id and upper_inf(l.during)) and not exists (select 1 from rating_signoff s where s.unit_id = c.ancestor_id and s.year = wanted_year and s.round = 'final')) end,
    'Every review is submitted', case when wanted_id = 'year-end' then (select n from everyone) - (select count(*) from review r join who using (person_id) where r.year = wanted_year and r.kind = 'manager' and r.submitted_on is not null) end,
    -- Everyone ready for a decision has every one they need. A case that was sent back is waiting for its manager, not for a leader.
    'Every candidate has a decision', case when wanted_id = 'year-end' then (select count(*) from app.case_waits(wanted_year + 1) w join who using (person_id) where w.ready) end,
    'The operating committee has signed Managing Director numbers', case when wanted_id = 'year-end' then (select count(*) from (select 1 where not exists (select 1 from committee_signoff where radar_year = wanted_year + 1)) x) end,
    'Every nominee has been checked for eligibility', case when wanted_id = 'nominations' then (select count(*) from promotion_case c join who using (person_id) where c.radar_year = wanted_year + 1 and not exists (select 1 from eligibility e where e.case_id = c.id)) end))
  into out;
  return out; -- how many are left for each; zero means it is done
end $$;
revoke execute on function app.follows, app.season_facts, app.sync_ratings from public;
grant execute on function app.follows, app.season_facts to talent_app;

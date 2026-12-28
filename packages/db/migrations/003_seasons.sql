-- A rating's state follows its season. Nobody sets it by hand, so a gate and the records behind it can never disagree.
create function app.follows(wanted_id text, wanted_year int, person int) returns char(2) language sql stable security definer set search_path = public, pg_temp as $$
  -- The country whose season applies to this person: their own if it has a variant, otherwise the usual one (null).
  select a.country from assignment a where a.person_id = person and upper_inf(a.during)
    and exists (select 1 from season s where s.id = wanted_id and s.year = wanted_year and s.country = a.country) $$;

create function app.sync_ratings() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare signed jsonb := jsonb_path_query_array(new.state, '$.signed[*].gate'); want text;
begin
  if new.id = 'year-end' then
    want := case when signed ? 'year-locked' then 'locked' when signed ? 'ratings-closed' then 'closed' else 'open' end;
    update rating set state = want where year = new.year and round = 'final' and state <> want and app.follows(new.id, new.year, person_id) is not distinct from new.country;
  elsif new.id = 'mid-year' then
    want := case when signed ? 'mid-closed' then 'closed' else 'open' end;
    update rating set state = want where year = new.year and round = 'mid' and state in ('open', 'closed') and state <> want and app.follows(new.id, new.year, person_id) is not distinct from new.country;
  end if;
  return null;
end $$;
create trigger sync after update of state on season for each row execute function app.sync_ratings();

-- What a gate needs to know, counted across everyone the season applies to. Counts only, and only for people who can sign.
create function app.season_facts(wanted_id text, wanted_year int, wanted_country char(2)) returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare out jsonb;
begin
  if not (app.holds('hr') or app.holds('committee') or app.holds('admin')) then return '{}'; end if;
  with who as (select a.person_id from assignment a where upper_inf(a.during) and a.manager_id is not null and app.follows(wanted_id, wanted_year, a.person_id) is not distinct from wanted_country)
  select jsonb_build_object(
    'Everyone has a What and a How', (select count(*) from who where not exists (select 1 from rating r where r.person_id = who.person_id and r.year = wanted_year and r.round = case wanted_id when 'mid-year' then 'mid' else 'final' end)),
    'Every review is submitted', (select count(*) from who where not exists (select 1 from review r where r.person_id = who.person_id and r.year = wanted_year and r.kind = 'manager' and r.submitted_on is not null)),
    'Every candidate has a decision', (select count(*) from promotion_case c join who on who.person_id = c.person_id where c.radar_year = wanted_year + 1 and c.outcome = 'on the radar' and not exists (select 1 from case_decision d where d.case_id = c.id)),
    'Every nominee has been checked for eligibility', (select count(*) from promotion_case c join who on who.person_id = c.person_id where c.radar_year = wanted_year + 1 and not exists (select 1 from eligibility e where e.case_id = c.id)))
  into out;
  return out; -- how many are left for each; zero means it is done
end $$;
revoke execute on function app.follows, app.season_facts, app.sync_ratings from public;
grant execute on function app.follows, app.season_facts to talent_app;

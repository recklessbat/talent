-- ---------- Evaluate ----------
create function app.directs(someone int) returns boolean language sql stable security definer set search_path = public, pg_temp as $$ select exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = someone and v.direct) $$;
-- A year can be written about until HR locks it.
create function app.year_open(someone int, wanted_year int) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select wanted_year between app.this_year() - 1 and app.this_year() and not exists (select 1 from rating r where r.person_id = someone and r.year = wanted_year and r.round = 'final' and r.state = 'locked') $$;
create policy i on review for insert with check (author_id = app.actor() and app.year_open(person_id, year) and ((kind = 'self' and person_id = app.actor()) or (kind = 'manager' and app.directs(person_id))));
create policy u on review for update using (author_id = app.actor() and app.year_open(person_id, year)) with check (author_id = app.actor() and (kind = 'self' or app.directs(person_id)));

-- The manager says they have talked. Only then does the employee see the review and the ratings, and only once HR has locked the year.
create function app.we_talked(someone int, wanted_year int) returns text language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not app.directs(someone) then raise exception 'Not allowed'; end if;
  if not exists (select 1 from rating where person_id = someone and year = wanted_year and round = 'final' and state = 'locked') then return 'HR has not locked the year yet'; end if;
  if not exists (select 1 from review where person_id = someone and year = wanted_year and kind = 'manager' and submitted_on is not null) then return 'There is no finished review to share'; end if;
  update rating set released_on = app.today() where person_id = someone and year = wanted_year and released_on is null and state = 'locked';
  update review set released_on = app.today() where person_id = someone and year = wanted_year and kind = 'manager' and released_on is null;
  if found then insert into notice (person_id, about_id, says) values (someone, null, 'Your ' || wanted_year || ' readout is ready'); end if;
  return null;
end $$;
-- How far along reviews are, for whoever leads or covers these people. Counts only.
create function app.review_counts(wanted_year int, only_direct boolean, as_hr boolean) returns table ("all" int, submitted int, self int, talked int, locked boolean) language sql stable security definer set search_path = public, pg_temp as $$
  with mine as materialized (select v.person_id from coverage v join directory d using (person_id) where v.viewer_id = app.actor() and case when as_hr then v.hr when only_direct then v.direct else v.leads end and d.manager_id is not null)
  select (select count(*)::int from mine), (select count(*)::int from review r join mine using (person_id) where r.year = wanted_year and r.kind = 'manager' and r.submitted_on is not null), (select count(*)::int from review r join mine using (person_id) where r.year = wanted_year and r.kind = 'self' and r.submitted_on is not null),
    (select count(*)::int from rating t join mine using (person_id) where t.year = wanted_year and t.round = 'final' and t.released_on is not null), exists (select 1 from rating t join mine using (person_id) where t.year = wanted_year and t.round = 'final' and t.state = 'locked') $$;
revoke execute on function app.directs, app.year_open, app.we_talked, app.review_counts from public;
grant execute on function app.directs, app.year_open, app.we_talked, app.review_counts to talent_app;
grant insert (person_id, year, kind, author_id, what_text, how_text, what_draft, how_draft, submitted_on), update (what_text, how_text, what_draft, how_draft, submitted_on) on review to talent_app;

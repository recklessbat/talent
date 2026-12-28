-- ---------- Calibrate ----------
-- One row per unit and round. While it is there, ratings in that unit hold still for its leader and everyone below.
create table rating_signoff (unit_id int not null references org_unit, year int not null, round text not null check (round in ('mid', 'final')), signed_by int not null references person, on_date date not null, primary key (unit_id, year, round));
-- Every change to a rating, for the people who can see that rating. The audit trail keeps its own copy.
create table rating_change (id bigint generated always as identity primary key, person_id int not null references person, year int not null, round text not null, by_id int not null references person, on_date date not null, in_review boolean not null, what_was text, how_was text, what text, how text);
create index on rating_change (person_id, year, round, id);
-- Someone looked at an evidence check and kept the rating.
create table rating_kept (person_id int not null references person, year int not null, round text not null, aspect text not null check (aspect in ('What', 'How')), by_id int not null references person, on_date date not null, primary key (person_id, year, round, aspect));
alter table rating_signoff enable row level security;
alter table rating_change enable row level security;
alter table rating_kept enable row level security;
create policy r on rating_signoff for select using (exists (select 1 from coverage v where v.viewer_id = app.actor()));
create policy r on rating_change for select using (exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = rating_change.person_id));
create policy r on rating_kept for select using (exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = rating_kept.person_id));
create policy i on rating_kept for insert with check (by_id = app.actor() and app.leads(person_id));
create policy i on rating for insert with check (rater_id = app.actor() and state = 'open' and year = app.this_year() and app.leads(person_id) and app.rating_free(person_id, year, round));
create trigger audit after insert or update or delete on rating_signoff for each row execute function app.on_change();
create trigger audit after insert on rating_kept for each row execute function app.on_change();

create function app.keep_rating_change() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.rater_id is distinct from app.actor() then return null; end if; -- The season copied it, nobody chose it
  if tg_op = 'INSERT' then insert into rating_change (person_id, year, round, by_id, on_date, in_review, what, how) values (new.person_id, new.year, new.round, app.actor(), app.today(), false, new.what, new.how);
  elsif (new.what, new.how) is distinct from (old.what, old.how) then insert into rating_change (person_id, year, round, by_id, on_date, in_review, what_was, how_was, what, how) values (new.person_id, new.year, new.round, app.actor(), app.today(), old.state = 'closed', old.what, old.how, new.what, new.how); end if;
  return null;
end $$;
create trigger keep after insert or update on rating for each row execute function app.keep_rating_change();

-- Units anywhere below this one that have a leader and have not signed.
create function app.unsigned_below(wanted int, wanted_year int, wanted_round text) returns setof int language sql stable security definer set search_path = public, pg_temp as $$
  select u.unit_id from unit_closure u where u.ancestor_id = wanted and u.unit_id <> wanted and exists (select 1 from unit_leader l where l.unit_id = u.unit_id and upper_inf(l.during)) and not exists (select 1 from rating_signoff s where s.unit_id = u.unit_id and s.year = wanted_year and s.round = wanted_round) $$;

-- The door for signing. Returns null when it worked, or the reason it did not.
create function app.sign_ratings(wanted int, wanted_year int, wanted_round text) returns text language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from unit_leader where unit_id = wanted and person_id = app.actor() and upper_inf(during)) then raise exception 'Not allowed'; end if;
  perform pg_advisory_xact_lock(wanted_year, wanted);
  if exists (select 1 from rating_signoff where unit_id = wanted and year = wanted_year and round = wanted_round) then return 'These ratings are already signed off'; end if;
  if exists (select 1 from app.unsigned_below(wanted, wanted_year, wanted_round)) then return 'A unit below has not signed yet'; end if;
  if exists (select 1 from unit_closure c join directory d on d.unit_id = c.unit_id join coverage v on v.viewer_id = app.actor() and v.person_id = d.person_id and v.leads
    left join rating r on r.person_id = d.person_id and r.year = wanted_year and r.round = wanted_round where c.ancestor_id = wanted and (r.what is null or r.how is null)) then return 'Someone has no What or How yet'; end if;
  insert into rating_signoff values (wanted, wanted_year, wanted_round, app.actor(), app.today());
  insert into notice (person_id, about_id, says) select l.person_id, null, (select p.name from person p where p.id = app.actor()) || ' signed off ratings for ' || u.name from org_unit u join unit_leader l on upper_inf(l.during) and l.unit_id = (select c.ancestor_id from unit_closure c where c.unit_id = wanted and c.ancestor_id <> wanted and exists (select 1 from unit_leader x where x.unit_id = c.ancestor_id and upper_inf(x.during))
        order by (select count(*) from unit_closure y where y.unit_id = c.ancestor_id) desc limit 1) where u.id = wanted and l.person_id <> app.actor();
  return null;
end $$;

-- Opens one unit again. Its own leader can, or anyone who leads a unit above, until the unit above has signed. Nothing else reopens.
create function app.reopen_ratings(wanted int, wanted_year int, wanted_round text) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare s record;
begin
  if not exists (select 1 from unit_closure c join unit_leader l on l.unit_id = c.ancestor_id and upper_inf(l.during) where c.unit_id = wanted and l.person_id = app.actor()) then raise exception 'Not allowed'; end if;
  perform pg_advisory_xact_lock(wanted_year, wanted);
  if exists (select 1 from unit_closure u join rating_signoff p on p.unit_id = u.ancestor_id and p.year = wanted_year and p.round = wanted_round where u.unit_id = wanted and u.ancestor_id <> wanted) then return 'The unit above has already signed'; end if;
  if exists (select 1 from rating where year = wanted_year and round = wanted_round and state <> 'open' and person_id in (select d.person_id from unit_closure c join directory d on d.unit_id = c.unit_id where c.ancestor_id = wanted) limit 1) then return 'HR has closed ratings'; end if;
  delete from rating_signoff where unit_id = wanted and year = wanted_year and round = wanted_round returning * into s;
  if s is null then return 'These ratings are not signed off'; end if;
  if s.signed_by <> app.actor() then insert into notice (person_id, about_id, says) values (s.signed_by, null, (select name from person where id = app.actor()) || ' sent ratings back for ' || (select name from org_unit where id = wanted)); end if;
  return null;
end $$;
revoke execute on function app.unsigned_below, app.sign_ratings, app.reopen_ratings, app.keep_rating_change, app.rating_free from public;
grant execute on function app.unsigned_below, app.sign_ratings, app.reopen_ratings, app.rating_free to talent_app;
grant select on rating_signoff, rating_change, rating_kept to talent_app;
grant insert (person_id, year, round, what, how, rater_id, state) on rating to talent_app;
grant insert on rating_kept to talent_app;

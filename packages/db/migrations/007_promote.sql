-- ---------- Promote ----------
create table sponsorship_term (case_id int not null, sponsor_id int not null, term_id int not null references list_term, kind text not null check (kind in ('strength', 'development')), primary key (case_id, sponsor_id, term_id, kind), foreign key (case_id, sponsor_id) references sponsorship on delete cascade);
create table committee_signoff (radar_year int primary key, signed_by int not null references person, on_date date not null);
alter table sponsorship_term enable row level security;
alter table committee_signoff enable row level security;
create trigger audit after insert or update or delete on sponsorship_term for each row execute function app.on_change();
create trigger audit after insert or update or delete on committee_signoff for each row execute function app.on_change();
create policy r on sponsorship_term for select using (exists (select 1 from sponsorship s where s.case_id = sponsorship_term.case_id and s.sponsor_id = sponsorship_term.sponsor_id));
create policy r on committee_signoff for select using (app.holds('committee') or app.holds('hr') or exists (select 1 from coverage v where v.viewer_id = app.actor()));
create index on sponsorship (sponsor_id) where answer = 'asked';
create index on promotion_case (radar_year, person_id);
create index on assignment (lower(during), person_id) where event = 'promotion';

-- People can be put on the radar up to three years ahead, until HR has checked everyone for that year.
create function app.radar_open(wanted int) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select wanted between app.this_year() + 1 and app.this_year() + 3 and (wanted > app.this_year() + 1
    or not exists (select 1 from season s where s.id = 'nominations' and s.year = wanted - 1 and s.country is null and jsonb_path_exists(s.state, '$.signed[*] ? (@.gate == "eligibility-checked")'))) $$;

-- The leaders who decide on each candidate: every unit from the person's own up to their business. Never a unit the candidate leads.
create function app.case_path(wanted_year int) returns table (case_id int, person_id int, unit_id int, depth int, decision text, signed_on date) language sql stable security definer set search_path = public, pg_temp as $$
  with led as materialized (select u.id, count(k.ancestor_id)::int as depth from org_unit u join unit_closure k on k.unit_id = u.id where u.kind <> 'firm' and exists (select 1 from unit_leader l where l.unit_id = u.id and upper_inf(l.during)) group by u.id)
  select c.id, c.person_id, u.id, u.depth, x.decision, x.signed_on
  from promotion_case c join directory d using (person_id) join unit_closure k on k.unit_id = d.unit_id join led u on u.id = k.ancestor_id left join case_decision x on x.case_id = c.id and x.unit_id = u.id
  where c.radar_year = wanted_year and c.outcome = 'on the radar' and not exists (select 1 from unit_leader l where l.unit_id = u.id and l.person_id = c.person_id and upper_inf(l.during)) $$;
-- Where each candidate is waiting: the lowest unit that has not approved them. Ready means the form is complete and HR has cleared them.
create function app.case_waits(wanted_year int) returns table (case_id int, person_id int, unit_id int, depth int, ready boolean) language sql stable security definer set search_path = public, pg_temp as $$
  select distinct on (p.case_id) p.case_id, p.person_id, p.unit_id, p.depth, coalesce(f.status = 'complete' and e.eligible, false) from app.case_path(wanted_year) p left join promotion_form f on f.case_id = p.case_id left join eligibility e on e.case_id = p.case_id
  where not (p.signed_on is not null and p.decision = 'approve') order by p.case_id, p.depth desc $$;
-- The same, for people the person asking may see.
create function app.waits_at(wanted_year int) returns table (case_id int, unit_id int, depth int, ready boolean) language sql stable security definer set search_path = public, pg_temp as $$
  select w.case_id, w.unit_id, w.depth, w.ready from app.case_waits(wanted_year) w join coverage v on v.viewer_id = app.actor() and v.person_id = w.person_id $$;

create function app.sponsors_needed() returns int language sql stable security definer set search_path = public, pg_temp as $$ select coalesce((select value::text::int from setting where key = 'confirmedSponsorsNeeded' and valid_from <= app.today() order by valid_from desc limit 1), 3) $$;

-- Puts someone on the radar. If they were considered before, their last form comes back as a draft and the same sponsors are asked again. No answer is carried over.
create function app.nominate(wanted int, wanted_year int) returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare cid int; past int; up text := (select (array['Associate','Vice President','Executive Director','Managing Director'])[rank] from directory where person_id = wanted);
begin
  if not app.leads(wanted) or not app.radar_open(wanted_year) or up is null then raise exception 'Not allowed'; end if;
  insert into promotion_case (person_id, radar_year, next_level, nominated_by, outcome) values (wanted, wanted_year, up, app.actor(), 'on the radar')
    on conflict (person_id, radar_year) do update set outcome = 'on the radar', nominated_by = app.actor() where promotion_case.outcome = 'taken off' returning id into cid;
  if cid is null then return null; end if;
  delete from sponsorship s where s.case_id = cid and app.sponsor_problem(wanted, s.sponsor_id, app.actor()) is not null; -- back on the radar, perhaps put forward by one of their old sponsors
  past := (select id from promotion_case where person_id = wanted and radar_year < wanted_year and outcome <> 'promoted' order by radar_year desc limit 1);
  insert into promotion_form (case_id, why, next_scope, status) select cid, coalesce(f.why, ''), coalesce(f.next_scope, ''), case when coalesce(f.why, '') = '' then 'not started' else 'draft' end from (select 1) one left join promotion_form f on f.case_id = past on conflict do nothing;
  insert into sponsorship (case_id, sponsor_id, relationship) select cid, s.sponsor_id, s.relationship from sponsorship s join person p on p.id = s.sponsor_id and p.left_on is null where s.case_id = past and app.sponsor_problem(wanted, s.sponsor_id, app.actor()) is null on conflict do nothing;
  return cid;
end $$;

-- Taking someone off, putting them back, or moving them to another year, while that year is open.
create policy u on promotion_case for update using (app.leads(person_id) and app.radar_open(radar_year) and outcome in ('on the radar', 'taken off')) with check (app.leads(person_id) and app.radar_open(radar_year) and outcome in ('on the radar', 'taken off'));
create function app.my_case(wanted int) returns boolean language sql stable security definer set search_path = public, pg_temp as $$ select exists (select 1 from promotion_case c where c.id = wanted and c.outcome = 'on the radar' and app.leads(c.person_id)) $$;
create policy u on promotion_form for update using (app.my_case(case_id) and (status <> 'complete' or exists (select 1 from promotion_case c where c.id = case_id and app.radar_open(c.radar_year)))) with check (app.my_case(case_id));
create policy i on sponsorship for insert with check (app.my_case(case_id) and answer = 'asked');
create policy d on sponsorship for delete using (app.my_case(case_id));
create policy u on sponsorship for update using (sponsor_id = app.actor() or app.my_case(case_id));
create policy i on sponsorship_term for insert with check (sponsor_id = app.actor());
create policy d on sponsorship_term for delete using (sponsor_id = app.actor());
create function app.sponsor_answers() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if (new.answer, new.note) is distinct from (old.answer, old.note) then
    if new.sponsor_id <> app.actor() then raise exception 'Only the sponsor can answer'; end if;
    if new.answer <> old.answer then insert into notice (person_id, about_id, says) select c.nominated_by, c.person_id, (select name from person where id = new.sponsor_id) || case new.answer when 'confirmed' then ' confirmed as a sponsor' else ' declined to sponsor' end from promotion_case c where c.id = new.case_id; end if;
  elsif new.sponsor_id <> app.actor() and old.answer <> 'asked' then raise exception 'The sponsor has already answered'; end if;
  return new;
end $$;
create trigger answers before update on sponsorship for each row when (session_user = 'talent_app') execute function app.sponsor_answers();

-- A form that was sent back and comes in again goes to the same leader, undecided.
create function app.form_returns() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.status = 'complete' and old.status <> 'complete' then delete from case_decision where case_id = new.case_id and decision = 'send back'; end if;
  return null;
end $$;
create trigger returns after update on promotion_form for each row execute function app.form_returns();

-- HR says yes or no. The reason is a separate record that only HR can read.
create policy i on eligibility for insert with check (set_by = app.actor() and exists (select 1 from promotion_case c join coverage v on v.person_id = c.person_id and v.viewer_id = app.actor() and v.hr where c.id = case_id and c.outcome in ('on the radar', 'not eligible')));
create policy u on eligibility for update using (exists (select 1 from promotion_case c join coverage v on v.person_id = c.person_id and v.viewer_id = app.actor() and v.hr where c.id = case_id and c.outcome in ('on the radar', 'not eligible'))) with check (set_by = app.actor());
create policy i on eligibility_reason for insert with check (exists (select 1 from promotion_case c join coverage v on v.person_id = c.person_id and v.viewer_id = app.actor() and v.hr where c.id = case_id));
create policy d on eligibility_reason for delete using (exists (select 1 from promotion_case c join coverage v on v.person_id = c.person_id and v.viewer_id = app.actor() and v.hr where c.id = case_id));
create function app.eligibility_sets() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update promotion_case set outcome = case when new.eligible then 'on the radar' else 'not eligible' end where id = new.case_id and outcome = case when new.eligible then 'not eligible' else 'on the radar' end;
  return null;
end $$;
create trigger sets after insert or update on eligibility for each row when (session_user = 'talent_app') execute function app.eligibility_sets();

create function app.leads_unit(wanted int) returns boolean language sql stable security definer set search_path = public, pg_temp as $$ select exists (select 1 from unit_leader where unit_id = wanted and person_id = app.actor() and upper_inf(during)) $$;
-- One leader's decisions, kept as a draft. Null clears one. Returns how many changed.
create function app.decide(wanted_unit int, wanted_year int, cases int[], wanted text) returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  if not app.leads_unit(wanted_unit) then raise exception 'Not allowed'; end if;
  if wanted is null then delete from case_decision d using app.waits_at(wanted_year) w where d.case_id = w.case_id and d.unit_id = wanted_unit and w.unit_id = wanted_unit and d.signed_on is null and d.case_id = any (cases);
  else insert into case_decision (case_id, unit_id, leader_id, decision) select w.case_id, wanted_unit, app.actor(), wanted from app.waits_at(wanted_year) w where w.unit_id = wanted_unit and w.ready and w.case_id = any (cases)
    on conflict (case_id, unit_id) do update set decision = excluded.decision, leader_id = excluded.leader_id where case_decision.signed_on is null; end if;
  get diagnostics n = row_count;
  return n;
end $$;
-- Approves the slate. Every candidate needs a decision, and every unit below goes first. Returns null when it worked, or the reason it did not.
create function app.approve_slate(wanted_unit int, wanted_year int) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare mine int[]; me text := (select name from person where id = app.actor()); here text := (select name from org_unit where id = wanted_unit); up int;
begin
  if not app.leads_unit(wanted_unit) then raise exception 'Not allowed'; end if;
  perform pg_advisory_xact_lock(wanted_year, wanted_unit);
  if exists (select 1 from app.case_waits(wanted_year) w join unit_closure c on c.unit_id = w.unit_id and c.ancestor_id = wanted_unit where w.unit_id <> wanted_unit and w.ready) then return 'A unit below has not finished yet'; end if;
  mine := array(select w.case_id from app.waits_at(wanted_year) w where w.unit_id = wanted_unit and w.ready);
  if cardinality(mine) = 0 then return 'There is nothing to approve'; end if;
  if exists (select 1 from unnest(mine) m where not exists (select 1 from case_decision d where d.case_id = m and d.unit_id = wanted_unit)) then return 'Everyone needs a decision first'; end if;
  update case_decision set signed_on = app.today(), leader_id = app.actor() where unit_id = wanted_unit and signed_on is null and case_id = any (mine);
  update promotion_form set status = 'draft' where case_id in (select case_id from case_decision where unit_id = wanted_unit and case_id = any (mine) and decision = 'send back');
  update promotion_case set outcome = 'declined' where id in (select case_id from case_decision where unit_id = wanted_unit and case_id = any (mine) and decision = 'decline');
  insert into notice (person_id, about_id, says) select c.nominated_by, c.person_id, me || case d.decision when 'send back' then ' sent a promotion form back to you' else ' declined a promotion' end
    from case_decision d join promotion_case c on c.id = d.case_id where d.unit_id = wanted_unit and d.case_id = any (mine) and d.decision <> 'approve' and c.nominated_by <> app.actor();
  up := (select c.ancestor_id from unit_closure c join org_unit u on u.id = c.ancestor_id and u.kind <> 'firm' where c.unit_id = wanted_unit and c.ancestor_id <> wanted_unit and exists (select 1 from unit_leader l where l.unit_id = c.ancestor_id and upper_inf(l.during))
    order by (select count(*) from unit_closure y where y.unit_id = c.ancestor_id) desc limit 1);
  insert into notice (person_id, about_id, says) select l.person_id, null, me || ' approved promotions for ' || here from unit_leader l where l.unit_id = up and upper_inf(l.during) and l.person_id <> app.actor();
  return null;
end $$;

-- How many people the person asking looks after moved to each level in one January.
create function app.moves(wanted_year int, only_direct boolean, as_hr boolean, in_unit int) returns table (level text, n int) language sql stable security definer set search_path = public, pg_temp as $$
  select a.level, count(*)::int from assignment a join coverage v on v.person_id = a.person_id and v.viewer_id = app.actor() and case when as_hr then v.hr when only_direct then v.direct else v.leads end
  where a.event = 'promotion' and lower(a.during) >= make_date(wanted_year, 1, 1) and lower(a.during) < make_date(wanted_year + 1, 1, 1)
    and (in_unit is null or exists (select 1 from directory d join unit_closure k on k.unit_id = d.unit_id and k.ancestor_id = in_unit where d.person_id = a.person_id)) group by 1 $$;

-- Managing Director numbers for every business. Counts only, for the operating committee and HR.
create function app.director_numbers(wanted_year int) returns table (unit_id int, business text, leader text, people int, today int, last_january int, moving int, waiting int) language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not (app.holds('committee') or app.holds('hr')) then return; end if;
  return query with biz as materialized (select k.unit_id as uid, u.id as bid from org_unit u join unit_closure k on k.ancestor_id = u.id where u.kind = 'business'),
    size as (select b.bid, count(*)::int as n, count(*) filter (where d.level = 'Managing Director')::int as md from directory d join biz b on b.uid = d.unit_id group by 1),
    was as (select b.bid, count(*)::int as n from assignment a join directory d using (person_id) join biz b on b.uid = d.unit_id where a.event = 'promotion' and a.level = 'Managing Director' and lower(a.during) >= make_date(wanted_year - 1, 1, 1) and lower(a.during) < make_date(wanted_year, 1, 1) group by 1),
    held as materialized (select w.case_id from app.case_waits(wanted_year) w where w.ready),
    going as (select b.bid, count(*)::int as n, count(h.case_id)::int as held from promotion_case c join directory d using (person_id) join biz b on b.uid = d.unit_id left join held h on h.case_id = c.id left join promotion_form f on f.case_id = c.id
      where c.radar_year = wanted_year and c.next_level = 'Managing Director' and (c.outcome = 'promoted' or (c.outcome = 'on the radar' and f.status = 'complete')) group by 1)
  select u.id, u.name, (select string_agg(p.name, ' and ' order by p.name) from unit_leader l join person p on p.id = l.person_id where l.unit_id = u.id and upper_inf(l.during)), coalesce(s.n, 0), coalesce(s.md, 0), coalesce(w.n, 0), coalesce(g.n, 0), coalesce(g.held, 0)
  from org_unit u left join size s on s.bid = u.id left join was w on w.bid = u.id left join going g on g.bid = u.id where u.kind = 'business' order by u.name;
end $$;
-- Whether the committee can sign now. Home asks this, so it has to be quick.
create function app.directors_ready(wanted_year int) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select app.holds('committee') and not exists (select 1 from committee_signoff where radar_year = wanted_year) and not exists (select 1 from app.case_waits(wanted_year) w join promotion_case c on c.id = w.case_id where w.ready and c.next_level = 'Managing Director') $$;
create function app.sign_directors(wanted_year int) returns text language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not app.holds('committee') then raise exception 'Not allowed'; end if;
  if exists (select 1 from committee_signoff where radar_year = wanted_year) then return 'These numbers are already signed'; end if;
  if not app.directors_ready(wanted_year) then return 'A business has not finished yet'; end if;
  insert into committee_signoff values (wanted_year, app.actor(), app.today());
  return null;
end $$;
-- Sends one business back to its leader, who decides again on Managing Director moves only.
create function app.send_back_directors(wanted_unit int, wanted_year int) returns text language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not app.holds('committee') then raise exception 'Not allowed'; end if;
  if exists (select 1 from committee_signoff where radar_year = wanted_year) then return 'These numbers are already signed'; end if;
  delete from case_decision d using promotion_case c where c.id = d.case_id and d.unit_id = wanted_unit and c.radar_year = wanted_year and c.outcome = 'on the radar' and c.next_level = 'Managing Director';
  if not found then return 'There is nothing to send back'; end if;
  insert into notice (person_id, about_id, says) select l.person_id, null, 'The operating committee sent back Managing Director numbers for ' || (select name from org_unit where id = wanted_unit) from unit_leader l where l.unit_id = wanted_unit and upper_inf(l.during) and l.person_id <> app.actor();
  return null;
end $$;

-- When HR signs off, everyone approved, cleared and sponsored goes through. Managers hear, and nobody else. Reopening puts the slate back.
create function app.settle_promotions() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare had boolean := old.state->'signed' @> '[{"gate":"promotions-signed"}]'; has boolean := new.state->'signed' @> '[{"gate":"promotions-signed"}]';
begin
  if new.id <> 'year-end' or had = has then return null; end if;
  if has then
    update promotion_case c set outcome = case when not exists (select 1 from app.case_waits(new.year + 1) w where w.case_id = c.id) and exists (select 1 from promotion_form f where f.case_id = c.id and f.status = 'complete') and exists (select 1 from eligibility e where e.case_id = c.id and e.eligible)
        and (select count(*) from sponsorship s where s.case_id = c.id and s.answer = 'confirmed') >= app.sponsors_needed() then 'promoted' else 'not promoted' end
      where c.radar_year = new.year + 1 and c.outcome = 'on the radar' and c.person_id in (select app.follows(new.id, new.year, new.country));
    insert into notice (person_id, about_id, says) select d.manager_id, c.person_id, case c.outcome when 'promoted' then 'A promotion is final. You can tell them now' else 'A promotion did not go through this year' end from promotion_case c join directory d using (person_id)
      where c.radar_year = new.year + 1 and c.outcome in ('promoted', 'not promoted') and d.manager_id is not null and c.person_id in (select app.follows(new.id, new.year, new.country));
  else update promotion_case set outcome = 'on the radar' where radar_year = new.year + 1 and outcome in ('promoted', 'not promoted') and person_id in (select app.follows(new.id, new.year, new.country)); end if;
  return null;
end $$;
create trigger settle after update of state on season for each row execute function app.settle_promotions();

revoke execute on function app.radar_open, app.case_path, app.case_waits, app.waits_at, app.sponsors_needed, app.nominate, app.moves, app.my_case, app.sponsor_answers, app.form_returns, app.eligibility_sets, app.leads_unit, app.decide, app.approve_slate, app.director_numbers, app.directors_ready, app.sign_directors, app.send_back_directors, app.settle_promotions from public;
grant execute on function app.radar_open, app.waits_at, app.nominate, app.moves, app.my_case, app.leads_unit, app.decide, app.approve_slate, app.director_numbers, app.directors_ready, app.sign_directors, app.send_back_directors to talent_app;
grant select on sponsorship_term, committee_signoff to talent_app;
grant update (outcome, radar_year) on promotion_case to talent_app;
grant update (why, next_scope, status) on promotion_form to talent_app;
grant insert (case_id, sponsor_id, relationship), update (relationship, answer, note), delete on sponsorship to talent_app;
grant insert, delete on sponsorship_term to talent_app;
grant insert, update (eligible, set_by) on eligibility to talent_app;
grant insert, delete on eligibility_reason to talent_app;

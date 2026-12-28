-- ---------- Goals ----------
-- Where next year's set of goals stands: sent by the person, then agreed by whoever leads them.
create table goal_plan (person_id int not null references person, year int not null, sent_on date not null, agreed_on date, agreed_by int references person, primary key (person_id, year), check (agreed_by <> person_id));
alter table goal_plan enable row level security;
create trigger audit after insert or update or delete on goal_plan for each row execute function app.on_change();
create trigger audit after insert or update or delete on evidence for each row execute function app.on_change();

create function app.leads(someone int) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = someone and v.leads) $$;
create function app.this_year() returns int language sql stable as $$ select extract(year from app.today())::int $$;

create policy r on goal_plan for select using (person_id = app.actor() or exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = goal_plan.person_id));
create policy i on goal_plan for insert with check (person_id = app.actor() and agreed_on is null);
create policy u on goal_plan for update using (person_id = app.actor() or app.leads(person_id)) with check ((person_id = app.actor() and agreed_on is null) or (app.leads(person_id) and agreed_by = app.actor()));

create policy i on goal for insert with check (((person_id = app.actor() and source in ('self', 'organization', 'firm')) or (app.leads(person_id) and source in ('manager', 'organization', 'firm'))) and year >= app.this_year());
create policy u on goal for update using ((person_id = app.actor() or app.leads(person_id)) and year >= app.this_year());
-- Only a goal nobody has started on can be taken back: one for next year, before the set is agreed.
create policy d on goal for delete using ((person_id = app.actor() or app.leads(person_id)) and year > app.this_year() and not exists (select 1 from goal_plan p where p.person_id = goal.person_id and p.year = goal.year and p.agreed_on is not null));
create policy i on goal_partner for insert with check (exists (select 1 from goal g where g.id = goal_id and (g.person_id = app.actor() or app.leads(g.person_id))));
create policy i on evidence for insert with check (pinned_by = app.actor() and (person_id = app.actor() or app.leads(person_id)));
-- People can take back what they pinned until HR locks the year.
create policy d on evidence for delete using (pinned_by = app.actor() and not exists (select 1 from rating r where r.person_id = evidence.person_id and r.year = extract(year from evidence.pinned_on) and r.round = 'final' and r.state = 'locked'));

grant select on goal_plan to talent_app;
grant insert (person_id, year, sent_on), update (sent_on, agreed_on, agreed_by) on goal_plan to talent_app;
grant insert (person_id, year, text, category, source, objective_id, status), update (text, category, status), delete on goal to talent_app;
grant insert on goal_partner to talent_app;
grant insert (person_id, pinned_by, pinned_on, source, source_ref, excerpt, goal_id), delete on evidence to talent_app;
alter table goal_partner drop constraint goal_partner_goal_id_fkey, add foreign key (goal_id) references goal on delete cascade;

-- Sends one goal down to chosen teams. "Adapt" gives it to the team's leader, to make their own and pass on.
-- "As written" gives it to everyone in the team in the same words. Returns how many people received it.
create function app.cascade(wanted_year int, wanted_text text, wanted_category text, parent int, teams jsonb) returns table (objective int, people int) language plpgsql security definer set search_path = public, pg_temp as $$
declare oid int; got int := 0; n int; t record; mine int := (select unit_id from directory where person_id = app.actor());
begin
  if wanted_year < app.this_year() then raise exception 'That year is over'; end if;
  insert into objective (unit_id, year, text, category, parent_id, set_by) values (mine, wanted_year, wanted_text, wanted_category, parent, app.actor()) returning id into oid;
  for t in select (x->>'leader')::int as leader, x->>'how' as how from jsonb_array_elements(teams) x loop
    if not exists (select 1 from coverage v where v.viewer_id = app.actor() and v.person_id = t.leader and v.direct) then raise exception 'Not allowed'; end if;
    insert into goal (person_id, year, text, category, source, objective_id, status)
      select who, wanted_year, wanted_text, wanted_category, 'organization', oid, 'Not started' from (select t.leader as who union select h.person_id from hierarchy h where t.how = 'as written' and h.leader_id = t.leader) w;
    get diagnostics n = row_count; got := got + n;
  end loop;
  return query select oid, got;
end $$;

-- Undo after removing a note. Only by whoever removed it, and only the same day.
create function app.restore_note(wanted bigint) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update note n set text = (select v.text from note_version v where v.note_id = n.id order by v.version desc limit 1) where n.id = wanted and n.removed_by = app.actor() and n.removed_on = app.today();
  return found;
end $$;
revoke execute on function app.leads, app.this_year, app.cascade, app.restore_note from public;
grant execute on function app.leads, app.this_year, app.cascade, app.restore_note to talent_app;

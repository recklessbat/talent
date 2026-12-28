-- ---------- Drafts ----------
-- What an AI model wrote, for whom, from which records and by which model. Kept so that opening a page twice gives the same words, and so that an auditor can see where they came from.
create table ai_draft (
  id bigint generated always as identity primary key, person_id int not null references person, for_id int not null references person, year int not null, section text not null check (section in ('what', 'how', 'why', 'next', 'talk')),
  print text not null, text text not null, sources text[] not null check (cardinality(sources) > 0), missed jsonb, model text not null, made_on date not null, unique (for_id, person_id, year, section, print), check (for_id <> person_id));
alter table ai_draft enable row level security;
create policy r on ai_draft for select using (for_id = app.actor());
create policy i on ai_draft for insert with check (for_id = app.actor() and app.leads(person_id));
create trigger audit after insert or update or delete on ai_draft for each row execute function app.on_change();
grant select on ai_draft to talent_app;
grant insert (person_id, for_id, year, section, print, text, sources, missed, model, made_on) on ai_draft to talent_app;

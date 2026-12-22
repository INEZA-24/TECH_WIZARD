-- Run once in the portfolio's Supabase SQL editor before deploying either site.
-- Like rls.sql, this uses the approved portfolio administrator's Auth UUID.
-- A second run stops at CREATE TABLE and cannot reinsert deleted records.
begin;

create table public.achievements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (btrim(title) <> ''),
  description text not null check (btrim(description) <> ''),
  organization text not null default '',
  date_label text not null check (btrim(date_label) <> ''),
  categories text[] not null check (
    cardinality(categories) > 0 and
    categories <@ array['recognition', 'competition', 'leadership']::text[]
  ),
  icon text not null default 'fa-award' check (icon ~ '^fa-[a-z0-9-]+$'),
  certificate_file text not null default '' check (
    certificate_file = '' or (
      certificate_file !~ '[/\\]' and
      certificate_file ~* '\.(pdf|webp|png|jpe?g)$'
    )
  ),
  external_url text not null default '' check (external_url = '' or external_url ~* '^https?://[^[:space:]]+$'),
  -- Null for standard entries, 1 for the main card, 2 and 3 for supporting cards.
  featured_position smallint check (featured_position between 1 and 3),
  featured_label text not null default '',
  sort_order integer not null default 0 check (sort_order >= 0),
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index achievements_published_position on public.achievements (featured_position)
  where published and featured_position is not null;
create index achievements_published_sort on public.achievements (published, sort_order, created_at desc);

create function public.touch_achievement() returns trigger
language plpgsql set search_path = pg_catalog as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger set_achievements_updated_at before update on public.achievements
  for each row execute function public.touch_achievement();

alter table public.achievements enable row level security;
revoke all on table public.achievements from anon, authenticated;
grant select on table public.achievements to anon, authenticated;
grant insert, update, delete on table public.achievements to authenticated;

-- Public visitors see published rows. Each role has one read policy.
create policy "Read published achievements" on public.achievements
  for select to anon using (published);
create policy "Read published achievements or manage drafts" on public.achievements
  for select to authenticated
  using (published or (select auth.uid()) = 'b2076c39-389f-441a-8e44-60543948c5b2'::uuid);
create policy "Create achievements as portfolio administrator" on public.achievements
  for insert to authenticated
  with check ((select auth.uid()) = 'b2076c39-389f-441a-8e44-60543948c5b2'::uuid);
create policy "Edit achievements as portfolio administrator" on public.achievements
  for update to authenticated
  using ((select auth.uid()) = 'b2076c39-389f-441a-8e44-60543948c5b2'::uuid)
  with check ((select auth.uid()) = 'b2076c39-389f-441a-8e44-60543948c5b2'::uuid);
create policy "Delete achievements as portfolio administrator" on public.achievements
  for delete to authenticated
  using ((select auth.uid()) = 'b2076c39-389f-441a-8e44-60543948c5b2'::uuid);

-- Keep one row per achievement, even for achievements in multiple lists.
insert into public.achievements
  (title, description, organization, date_label, categories, icon, certificate_file,
   featured_position, featured_label, sort_order, published)
values
  ('ICSC 2026: Qualification Round Special Honour',
   'Successfully participated in the 2026 Qualification Round and received a Special Honour after my submitted code was successfully evaluated and passed all test cases.',
   'International Computer Science Competition', '20 July 2026', '{competition,recognition}', 'fa-code',
   'ICSC_Qualification_Round_Certificate.pdf', 1, 'Competition & Recognition', 1, true),
  ('FTC Robotics: Certificate of Recognition',
   'Recognized for contribution and dedication in robotics, including robot design, engineering and strategic gameplay.',
   'College Saint André / FIRST', '2024', '{recognition}', 'fa-robot', '', 2, 'Recognition', 2, true),
  ('FLL National Finals: Two Finalist Medals at 16',
   'Reached the FLL National Finals with my team and earned two finalist medals at age 16, marking an early national-level robotics milestone.',
   'FIRST LEGO League', 'Age 16', '{recognition,competition}', 'fa-medal', '', 3, 'Robotics', 3, true),
  ('Open Source Hackathon: Repo-Pilot',
   'Built Repo-Pilot during an open-source hackathon focused on practical contribution tooling.',
   'Elite Coders', '2026', '{competition}', 'fa-code-branch', '', null, '', 4, true),
  ('Wavumbuzi Entrepreneurship Challenge',
   'Participated actively in the 5th Edition of the Wavumbuzi Entrepreneurship Challenge.',
   'Wavumbuzi Rwanda', '2025', '{competition}', 'fa-lightbulb', '', null, '', 5, true),
  ('Founder & Leader: TECH INSPIRES',
   'Leading a youth-focused technology initiative built around practical skills, innovation and access to opportunity.',
   '', '2026', '{leadership}', 'fa-people-group', '', null, '', 6, true),
  ('President: ICT & Innovation Club',
   'Leading student technology activities, workshops, competitions and innovation initiatives.',
   '', '2026', '{leadership}', 'fa-laptop-code', '', null, '', 7, true),
  ('Robotics: Team Contribution',
   'Contributing across robotics teams, competition preparation and practical engineering experiences.',
   '', '2026', '{leadership}', 'fa-robot', '', null, '', 8, true);

-- Verify the initial overview before committing the migration.
do $$
begin
  if (select count(*) from public.achievements where published) <> 8
    or (select count(*) from public.achievements where 'recognition' = any(categories)) <> 3
    or (select count(*) from public.achievements where 'competition' = any(categories)) <> 4
    or (select count(*) from public.achievements where 'leadership' = any(categories)) <> 3
    or (select count(featured_position) from public.achievements) <> 3 then
    raise exception 'Achievement totals do not match the portfolio';
  end if;
end;
$$;

commit;

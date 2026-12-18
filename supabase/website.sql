-- Apply to the church's Supabase project once. Existing tables are untouched.
-- Only Supabase Auth accounts granted an explicit staff role can access private data.
begin;
create table public.bjc_staff (
  account uuid primary key references auth.users(id) on delete cascade,
  attendance boolean not null default false,
  publish boolean not null default false,
  pastoral boolean not null default false
);
alter table public.bjc_staff enable row level security;
revoke all on public.bjc_staff from public, anon, authenticated;
grant select on public.bjc_staff to authenticated;
create policy own_staff_row on public.bjc_staff for select to authenticated
  using (account = (select auth.uid()));

create table public.bjc_website (
  id int primary key check (id=1),
  revision int not null default 0,
  content jsonb not null default '{}'::jsonb check(jsonb_typeof(content)='object' and octet_length(content::text)<500000)
);
alter table public.bjc_website enable row level security;
insert into public.bjc_website(id) values(1);
revoke all on public.bjc_website from public, anon, authenticated;
grant select on public.bjc_website to anon, authenticated;
grant update (content,revision) on public.bjc_website to authenticated;
create policy public_read on public.bjc_website for select to anon,authenticated using (true);
create policy staff_publish on public.bjc_website for update to authenticated
  using (exists(select 1 from public.bjc_staff where account=(select auth.uid()) and publish))
  with check (exists(select 1 from public.bjc_staff where account=(select auth.uid()) and publish));

create table public.bjc_care (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('Prayer','Contact')),
  topic text not null check (length(topic)<=100),
  sender text not null default '' check(length(sender)<=150),
  contact text not null default '' check(length(contact)<=200),
  message text not null check(length(trim(message)) between 1 and 4000),
  handled boolean not null default false
);
alter table public.bjc_care enable row level security;
revoke all on public.bjc_care from public, anon, authenticated;
grant insert(kind,topic,sender,contact,message) on public.bjc_care to anon,authenticated;
grant select,delete on public.bjc_care to authenticated;
grant update(handled) on public.bjc_care to authenticated;
create policy send_care on public.bjc_care for insert to anon,authenticated
  with check(not handled and exists (select 1 from public.bjc_website where content->>'receive'='true'));
create policy read_care on public.bjc_care for select to authenticated
  using(exists(select 1 from public.bjc_staff where account=(select auth.uid()) and pastoral));
create policy update_care on public.bjc_care for update to authenticated
  using(exists(select 1 from public.bjc_staff where account=(select auth.uid()) and pastoral));
create policy delete_care on public.bjc_care for delete to authenticated
  using(exists(select 1 from public.bjc_staff where account=(select auth.uid()) and pastoral));

-- Only aggregate counts. No roll of names or member IDs.
create table public.bjc_attendance (
  day date not null,
  gathering text not null check(length(trim(gathering)) between 1 and 100),
  headcount integer not null check (headcount between 0 and 1000000),
  primary key(day,gathering)
);
alter table public.bjc_attendance enable row level security;
revoke all on public.bjc_attendance from public, anon, authenticated;
grant select,insert,update on public.bjc_attendance to authenticated;
create policy manage_counts on public.bjc_attendance for all to authenticated
  using(exists(select 1 from public.bjc_staff where account=(select auth.uid()) and attendance))
  with check(exists(select 1 from public.bjc_staff where account=(select auth.uid()) and attendance));
commit;
-- After verifying staff identities, grant privileges from a trusted SQL console
-- using the corresponding Supabase Auth UUID, never a browser-provided member ID.
-- insert into public.bjc_staff(account,publish,pastoral,attendance) values ('STAFF_AUTH_UUID',true,true,true);

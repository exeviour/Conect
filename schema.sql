-- Konect database. Paste ALL of this into Supabase > SQL Editor and press Run (once).

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default 'New user' check (char_length(name) between 1 and 60),
  avatar text, cover text,
  bio text not null default '' check (char_length(bio) <= 500),
  details jsonb not null default '{}'::jsonb check (pg_column_size(details) < 8000),
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);
-- Phone, email and birthday: only the owner can read these.
create table public.private_details (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  data jsonb not null default '{}'::jsonb check (pg_column_size(data) < 4000)
);
create table public.blocks (
  blocker uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  blocked uuid not null references public.profiles(id) on delete cascade,
  primary key (blocker, blocked), check (blocker <> blocked)
);
create table public.friendships (
  requester uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  addressee uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted')),
  primary key (requester, addressee), check (requester <> addressee)
);
create unique index one_friendship on public.friendships (least(requester,addressee), greatest(requester,addressee));
create table public.posts (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null default 'post' check (kind in ('post','story','highlight')),
  body text not null default '' check (char_length(body) <= 5000),
  media jsonb not null default '[]'::jsonb check (jsonb_typeof(media) = 'array' and jsonb_array_length(media) <= 10),
  has_video boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.posts (created_at desc);
create table public.likes (
  post_id bigint not null references public.posts(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  primary key (post_id, user_id)
);
create table public.favorites (
  post_id bigint not null references public.posts(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  primary key (post_id, user_id)
);
create table public.comments (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.posts(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create table public.messages (
  id bigint generated always as identity primary key,
  sender uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  recipient uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index on public.messages (recipient, created_at desc);
create index on public.messages (sender, created_at desc);
create table public.listings (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  category text not null check (char_length(category) <= 60),
  price numeric(12,2) not null check (price >= 0),
  town text not null default '' check (char_length(town) <= 80),
  about text not null default '' check (char_length(about) <= 2000),
  photo text,
  sold boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.reports (
  id bigint generated always as identity primary key,
  reporter uuid default auth.uid() references public.profiles(id) on delete set null,
  target_type text not null check (target_type in ('post','comment','listing','user','message')),
  target_id text not null check (char_length(target_id) <= 60),
  reason text not null check (char_length(reason) between 1 and 500),
  created_at timestamptz not null default now()
);

-- Helpers
create function public.is_blocked(other uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocks where (blocker = auth.uid() and blocked = other) or (blocker = other and blocked = auth.uid())) $$;
create function public.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false) $$;
create function public.new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name) values (new.id, coalesce(nullif(left(trim(new.raw_user_meta_data->>'name'), 60), ''), 'New user'));
  return new;
end $$;
create trigger on_signup after insert on auth.users for each row execute function public.new_user();
create function public.delete_me() returns void language sql security definer set search_path = '' as $$
  delete from auth.users where id = auth.uid() $$;
revoke execute on function public.delete_me() from public, anon;
grant execute on function public.delete_me() to authenticated;

-- Security: nothing is allowed unless a rule below says so.
alter table public.profiles enable row level security;
alter table public.private_details enable row level security;
alter table public.blocks enable row level security;
alter table public.friendships enable row level security;
alter table public.posts enable row level security;
alter table public.likes enable row level security;
alter table public.favorites enable row level security;
alter table public.comments enable row level security;
alter table public.messages enable row level security;
alter table public.listings enable row level security;
alter table public.reports enable row level security;

revoke all on all tables in schema public from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (name, avatar, cover, bio, details) on public.profiles to authenticated;
grant select, insert, update on public.private_details to authenticated;
grant select, insert, delete on public.blocks, public.friendships, public.likes, public.favorites, public.posts, public.comments, public.listings to authenticated;
grant update (status) on public.friendships to authenticated;
grant update (sold) on public.listings to authenticated;
grant select, insert on public.messages, public.reports to authenticated;

create policy read on public.profiles for select to authenticated using (true);
create policy edit on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy own on public.private_details to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own on public.blocks to authenticated using (blocker = auth.uid()) with check (blocker = auth.uid());
create policy read on public.friendships for select to authenticated using (auth.uid() in (requester, addressee));
create policy ask on public.friendships for insert to authenticated with check (requester = auth.uid() and status = 'pending' and not public.is_blocked(addressee));
create policy accept on public.friendships for update to authenticated using (addressee = auth.uid()) with check (addressee = auth.uid());
create policy remove on public.friendships for delete to authenticated using (auth.uid() in (requester, addressee));
create policy read on public.posts for select to authenticated using (not public.is_blocked(user_id));
create policy add on public.posts for insert to authenticated with check (user_id = auth.uid());
create policy remove on public.posts for delete to authenticated using (user_id = auth.uid() or public.is_admin());
create policy read on public.likes for select to authenticated using (true);
create policy add on public.likes for insert to authenticated with check (user_id = auth.uid() and exists (select 1 from public.posts p where p.id = post_id));
create policy remove on public.likes for delete to authenticated using (user_id = auth.uid());
create policy own on public.favorites to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy read on public.comments for select to authenticated using (not public.is_blocked(user_id) and exists (select 1 from public.posts p where p.id = post_id));
create policy add on public.comments for insert to authenticated with check (user_id = auth.uid() and exists (select 1 from public.posts p where p.id = post_id));
create policy remove on public.comments for delete to authenticated using (user_id = auth.uid() or public.is_admin());
create policy read on public.messages for select to authenticated using (auth.uid() in (sender, recipient));
create policy send on public.messages for insert to authenticated with check (sender = auth.uid() and not public.is_blocked(recipient));
create policy read on public.listings for select to authenticated using (not public.is_blocked(user_id));
create policy add on public.listings for insert to authenticated with check (user_id = auth.uid());
create policy edit on public.listings for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy remove on public.listings for delete to authenticated using (user_id = auth.uid() or public.is_admin());
create policy add on public.reports for insert to authenticated with check (reporter = auth.uid());
create policy admin on public.reports for select to authenticated using (public.is_admin());

-- Photos and videos. Anyone who has a file's web address can open it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 52428800, array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime','video/3gpp']);
create policy "upload own" on storage.objects for insert to authenticated with check (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "list own" on storage.objects for select to authenticated using (bucket_id = 'media' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
create policy "delete own" on storage.objects for delete to authenticated using (bucket_id = 'media' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- Instant chat messages
alter publication supabase_realtime add table public.messages;

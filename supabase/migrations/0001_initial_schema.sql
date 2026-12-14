-- =============================================================================
-- LAGO — PostgreSQL + PostGIS Schema & Row Level Security (Supabase MVP Ready)
-- =============================================================================
-- Bao gom:
--   1. Core Users & Privacy Settings
--   2. Daily Circle (Friendships voi custom privacy tung nguoi)
--   3. Live Telemetry & Breadcrumbs (PostGIS)
--   4. Geo-Photos & Quick Reactions
--   5. Trip / Convoy Rooms, Members & Quick Waypoints
--   6. Trip Recaps (Phase 3)
--   7. Server-side Privacy Enforcement Function (get_visible_locations)
-- =============================================================================

-- Bat cac extension can thiet
create extension if not exists "pgcrypto";
create extension if not exists "postgis";

-- =============================================================================
-- ENUMS
-- =============================================================================

create type privacy_mode_enum as enum ('live', 'blurred', 'frozen');
create type custom_privacy_enum as enum ('default', 'live', 'blurred', 'frozen');
create type friendship_status_enum as enum ('pending', 'accepted', 'blocked');
create type activity_type_enum as enum ('still', 'walking', 'riding', 'sleeping');
create type trip_room_status_enum as enum ('active', 'ended');
create type waypoint_type_enum as enum ('fuel', 'rest', 'hazard', 'traffic', 'meetup');

-- =============================================================================
-- 1. USERS & DEVICE PUSH TOKENS
-- =============================================================================

create table public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null check (char_length(username) between 3 and 24),
  display_name text not null check (char_length(display_name) between 1 and 40),
  avatar_url text,
  privacy_mode privacy_mode_enum not null default 'live',
  -- Toa do chot khi nguoi dung bat che do Frozen (server tu luu)
  frozen_location geography(Point, 4326),
  frozen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.device_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  push_token text not null,
  widget_enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (user_id, push_token)
);

-- =============================================================================
-- 2. FRIENDSHIPS (Daily Circle)
-- Luu 2 chieu hoac 1 chieu co huong: o day dung quan he co huong cho custom_privacy
-- user_id la chu so huu cau hinh privacy doi voi friend_id
-- =============================================================================

create table public.friendships (
  user_id uuid not null references public.users(id) on delete cascade,
  friend_id uuid not null references public.users(id) on delete cascade,
  status friendship_status_enum not null default 'pending',
  -- Cai dat quyen rieng tu rieng cua user_id danh cho friend_id
  custom_privacy custom_privacy_enum not null default 'default',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);

create index idx_friendships_friend_status on public.friendships (friend_id, status);

-- =============================================================================
-- 3. LIVE LOCATIONS & BREADCRUMBS (Telemetry)
-- =============================================================================

create table public.live_locations (
  user_id uuid primary key references public.users(id) on delete cascade,
  location geography(Point, 4326) not null,
  speed_kmh real not null default 0 check (speed_kmh >= 0 and speed_kmh <= 400),
  heading real check (heading >= 0 and heading < 360),
  accuracy_m real,
  activity_type activity_type_enum not null default 'still',
  battery_level smallint check (battery_level between 0 and 100),
  is_charging boolean not null default false,
  updated_at timestamptz not null default now()
);

create index idx_live_locations_geo on public.live_locations using gist (location);

-- Vet duong di truc tiep (luu 1-2h cho Daily Circle hoac ca chuyen cho Trip)
create table public.location_breadcrumbs (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  trip_room_id uuid, -- Gan sau khi dinh nghia trip_rooms
  location geography(Point, 4326) not null,
  speed_kmh real not null default 0,
  recorded_at timestamptz not null default now()
);

create index idx_breadcrumbs_user_time on public.location_breadcrumbs (user_id, recorded_at desc);
create index idx_breadcrumbs_trip on public.location_breadcrumbs (trip_room_id, recorded_at asc)
  where trip_room_id is not null;

-- =============================================================================
-- 4. TRIP / CONVOY ROOMS, MEMBERS & WAYPOINTS
-- =============================================================================

create table public.trip_rooms (
  id uuid primary key default gen_random_uuid(),
  room_code text unique not null check (char_length(room_code) = 6),
  title text not null default 'Chuyến đi mới',
  host_id uuid not null references public.users(id) on delete cascade,
  status trip_room_status_enum not null default 'active',
  separation_alert_m integer not null default 2000 check (separation_alert_m between 300 and 20000),
  started_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now(),
  ended_at timestamptz
);

create index idx_trip_rooms_active_code on public.trip_rooms (room_code) where status = 'active';

create table public.trip_members (
  room_id uuid not null references public.trip_rooms(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  role text not null default 'member' check (role in ('host', 'member')),
  anomaly_status text check (anomaly_status in ('separated', 'stopped')),
  last_alert_at timestamptz,
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  primary key (room_id, user_id)
);

create index idx_trip_members_user_active on public.trip_members (user_id) where left_at is null;

alter table public.location_breadcrumbs
  add constraint fk_breadcrumbs_trip_room
  foreign key (trip_room_id) references public.trip_rooms(id) on delete set null;

create table public.trip_waypoints (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.trip_rooms(id) on delete cascade,
  creator_id uuid not null references public.users(id) on delete cascade,
  waypoint_type waypoint_type_enum not null,
  note text check (char_length(note) <= 120),
  location geography(Point, 4326) not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '3 hours')
);

create index idx_trip_waypoints_room_active on public.trip_waypoints (room_id, expires_at);

-- =============================================================================
-- 5. GEO-PHOTOS & QUICK REACTIONS
-- =============================================================================

create table public.geo_photos (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.users(id) on delete cascade,
  trip_room_id uuid references public.trip_rooms(id) on delete set null,
  image_url text not null,
  thumb_url text not null, -- Anh nen ~20KB rieng cho Home Screen Widget
  location geography(Point, 4326) not null,
  speed_at_capture real, -- Null neu nguoi dung tat telemetry watermark
  location_name text,    -- Vi du: "Quan 1, TP.HCM" hoac "Deo Hai Van"
  show_telemetry boolean not null default true,
  created_at timestamptz not null default now(),
  -- Mac dinh ton tai 24h tren map; neu thuoc Trip Room co the giu cho Recap
  expires_at timestamptz not null default (now() + interval '24 hours')
);

create index idx_geo_photos_sender_expires on public.geo_photos (sender_id, expires_at desc);
create index idx_geo_photos_trip on public.geo_photos (trip_room_id, created_at asc)
  where trip_room_id is not null;

create table public.photo_reactions (
  id uuid primary key default gen_random_uuid(),
  photo_id uuid not null references public.geo_photos(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  emoji text not null check (emoji in ('🔥', '❤️', '⚠️', '👀', '😂', '👏')),
  created_at timestamptz not null default now(),
  unique (photo_id, user_id, emoji)
);

-- =============================================================================
-- 6. TRIP RECAPS (Phase 3 — Nhat ky hanh trinh & The tong ket 9:16)
-- =============================================================================

create table public.trip_recaps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  trip_room_id uuid references public.trip_rooms(id) on delete set null,
  title text,
  route_line geography(LineString, 4326) not null, -- Polyline da rut gon bang ST_Simplify
  distance_km real not null default 0,
  max_speed_kmh real not null default 0,
  avg_speed_kmh real not null default 0,
  duration_sec integer not null default 0,
  started_at timestamptz not null,
  ended_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index idx_trip_recaps_user_time on public.trip_recaps (user_id, started_at desc);

-- =============================================================================
-- 7. ROW LEVEL SECURITY (RLS) & SERVER-SIDE PRIVACY ENFORCEMENT
-- =============================================================================

alter table public.users enable row level security;
alter table public.device_tokens enable row level security;
alter table public.friendships enable row level security;
alter table public.live_locations enable row level security;
alter table public.location_breadcrumbs enable row level security;
alter table public.trip_rooms enable row level security;
alter table public.trip_members enable row level security;
alter table public.trip_waypoints enable row level security;
alter table public.geo_photos enable row level security;
alter table public.photo_reactions enable row level security;
alter table public.trip_recaps enable row level security;

-- Users: doc duoc profile co ban cua minh va ban be / thanh vien cung phong
create policy "users_select_authenticated" on public.users
  for select to authenticated using (true);

create policy "users_insert_self" on public.users
  for insert to authenticated with check (auth.uid() = id);

create policy "users_update_self" on public.users
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- Device tokens: chi chu so huu duoc doc/ghi
create policy "device_tokens_self" on public.device_tokens
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Friendships: chi nguoi trong quan he moi xem/cap nhat duoc
create policy "friendships_select_involved" on public.friendships
  for select to authenticated using (auth.uid() = user_id or auth.uid() = friend_id);

create policy "friendships_manage_self" on public.friendships
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Live locations: TUYET DOI CHI CHO PHEP CHU SO HUU DOC/GHI TRUC TIEP
-- Nguoi khac phai goi ham get_visible_locations() de ap dung Blurred/Frozen o server!
create policy "live_locations_self_only" on public.live_locations
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Geo-photos: doc duoc anh cua minh, cua ban be da accept, hoac anh trong cung Trip Room
create policy "geo_photos_select_authorized" on public.geo_photos
  for select to authenticated using (
    sender_id = auth.uid()
    or (
      expires_at > now()
      and exists (
        select 1 from public.friendships f
        where f.user_id = geo_photos.sender_id
          and f.friend_id = auth.uid()
          and f.status = 'accepted'
      )
    )
    or (
      trip_room_id is not null
      and exists (
        select 1 from public.trip_members tm
        where tm.room_id = geo_photos.trip_room_id
          and tm.user_id = auth.uid()
      )
    )
  );

create policy "geo_photos_insert_self" on public.geo_photos
  for insert to authenticated with check (sender_id = auth.uid());

-- Location breadcrumbs: chi doc duoc cua minh, ban be dang o che do live, hoac thanh vien cung Trip Room active
create policy "breadcrumbs_insert_self" on public.location_breadcrumbs
  for insert to authenticated with check (user_id = auth.uid());

create policy "breadcrumbs_select_authorized" on public.location_breadcrumbs
  for select to authenticated using (
    user_id = auth.uid()
    or (
      trip_room_id is not null
      and exists (
        select 1 from public.trip_members tm
        where tm.room_id = location_breadcrumbs.trip_room_id
          and tm.user_id = auth.uid()
      )
    )
    or exists (
      select 1
      from public.friendships f
      join public.users u on u.id = f.user_id
      where f.user_id = location_breadcrumbs.user_id
        and f.friend_id = auth.uid()
        and f.status = 'accepted'
        and (
          (f.custom_privacy = 'default' and u.privacy_mode = 'live')
          or f.custom_privacy = 'live'
        )
    )
  );

-- Trip rooms & members
create policy "trip_rooms_select_member_or_active" on public.trip_rooms
  for select to authenticated using (
    status = 'active'
    or host_id = auth.uid()
    or exists (
      select 1 from public.trip_members tm
      where tm.room_id = trip_rooms.id and tm.user_id = auth.uid()
    )
  );

create policy "trip_rooms_insert_host" on public.trip_rooms
  for insert to authenticated with check (host_id = auth.uid());

create policy "trip_rooms_update_host" on public.trip_rooms
  for update to authenticated using (host_id = auth.uid());

create policy "trip_members_select_same_room" on public.trip_members
  for select to authenticated using (
    user_id = auth.uid()
    or exists (
      select 1 from public.trip_members me
      where me.room_id = trip_members.room_id and me.user_id = auth.uid()
    )
  );

create policy "trip_members_manage_self" on public.trip_members
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Trip waypoints: thanh vien trong phong xem va tao duoc
create policy "trip_waypoints_room_access" on public.trip_waypoints
  for all to authenticated using (
    exists (
      select 1 from public.trip_members tm
      where tm.room_id = trip_waypoints.room_id
        and tm.user_id = auth.uid()
        and tm.left_at is null
    )
  ) with check (
    creator_id = auth.uid()
    and exists (
      select 1 from public.trip_members tm
      where tm.room_id = trip_waypoints.room_id
        and tm.user_id = auth.uid()
        and tm.left_at is null
    )
  );

-- Photo reactions: xem va tha cam xuc tren anh minh duoc phep xem
create policy "photo_reactions_select_authorized" on public.photo_reactions
  for select to authenticated using (
    exists (select 1 from public.geo_photos gp where gp.id = photo_reactions.photo_id)
  );

create policy "photo_reactions_manage_self" on public.photo_reactions
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Trip recaps: chu so huu xem/quan ly
create policy "trip_recaps_self" on public.trip_recaps
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- =============================================================================
-- TRIGGER: Tu dong chot frozen_location khi chuyen privacy_mode -> 'frozen'
-- =============================================================================

create or replace function public.handle_user_freeze_snapshot()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  current_loc geography(Point, 4326);
begin
  if new.privacy_mode = 'frozen' and (old.privacy_mode is distinct from 'frozen') then
    select location into current_loc
    from public.live_locations
    where user_id = new.id;

    new.frozen_location := current_loc;
    new.frozen_at := now();
  elsif new.privacy_mode <> 'frozen' and old.privacy_mode = 'frozen' then
    new.frozen_location := null;
    new.frozen_at := null;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger trg_user_freeze_snapshot
  before update on public.users
  for each row
  execute function public.handle_user_freeze_snapshot();

-- =============================================================================
-- HAM RPC BAO MAT: get_visible_locations()
-- Ap dung chinh xac 3 che do Live / Blurred / Frozen ngay tai tang Database
-- =============================================================================

create or replace function public.get_visible_locations()
returns table (
  user_id uuid,
  display_name text,
  avatar_url text,
  effective_privacy privacy_mode_enum,
  lat double precision,
  lng double precision,
  blur_radius_m integer,
  speed_kmh real,
  heading real,
  activity_type activity_type_enum,
  battery_level smallint,
  is_charging boolean,
  updated_at timestamptz,
  shared_trip_room_id uuid
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  viewer_id uuid := auth.uid();
begin
  return query
  with active_convoy_peers as (
    -- Tim nhung nguoi dang chung Trip Room active voi viewer
    select distinct tm2.user_id as target_id, tm1.room_id
    from public.trip_members tm1
    join public.trip_rooms tr on tr.id = tm1.room_id and tr.status = 'active'
    join public.trip_members tm2 on tm2.room_id = tm1.room_id and tm2.left_at is null
    where tm1.user_id = viewer_id
      and tm1.left_at is null
      and tm2.user_id <> viewer_id
  ),
  authorized_targets as (
    -- Hop nhat Daily Circle (ban be accepted) va Convoy peers
    select
      u.id as target_id,
      u.display_name,
      u.avatar_url,
      u.privacy_mode as global_privacy,
      u.frozen_location,
      u.frozen_at,
      f.custom_privacy,
      cp.room_id as shared_room_id
    from public.users u
    left join public.friendships f
      on f.user_id = u.id and f.friend_id = viewer_id and f.status = 'accepted'
    left join active_convoy_peers cp
      on cp.target_id = u.id
    where f.user_id is not null or cp.target_id is not null
  ),
  resolved as (
    select
      t.*,
      ll.location as raw_loc,
      ll.speed_kmh as raw_speed,
      ll.heading as raw_heading,
      ll.activity_type as raw_activity,
      ll.battery_level as raw_battery,
      ll.is_charging as raw_charging,
      ll.updated_at as raw_updated_at,
      case
        -- Trong Trip Room active luon hien Live de dam bao an toan doi hinh
        when t.shared_room_id is not null then 'live'::privacy_mode_enum
        when t.custom_privacy is not null and t.custom_privacy <> 'default'
          then (t.custom_privacy::text)::privacy_mode_enum
        else t.global_privacy
      end as eff_privacy
    from authorized_targets t
    join public.live_locations ll on ll.user_id = t.target_id
  )
  select
    r.target_id as user_id,
    r.display_name,
    r.avatar_url,
    r.eff_privacy as effective_privacy,
    -- Toa do da duoc xu ly theo quyen rieng tu
    case
      when r.eff_privacy = 'live' then ST_Y(r.raw_loc::geometry)
      when r.eff_privacy = 'frozen' then ST_Y(coalesce(r.frozen_location, r.raw_loc)::geometry)
      -- Blurred: lam tron theo luoi ~0.006 do (~650m)
      when r.eff_privacy = 'blurred' then
        (round((ST_Y(r.raw_loc::geometry) / 0.006)::numeric) * 0.006)::double precision
    end as lat,
    case
      when r.eff_privacy = 'live' then ST_X(r.raw_loc::geometry)
      when r.eff_privacy = 'frozen' then ST_X(coalesce(r.frozen_location, r.raw_loc)::geometry)
      when r.eff_privacy = 'blurred' then
        (round((ST_X(r.raw_loc::geometry) / 0.006)::numeric) * 0.006)::double precision
    end as lng,
    case when r.eff_privacy = 'blurred' then 750 else 0 end as blur_radius_m,
    -- Chi hien thi toc do & huong di khi o che do Live
    case when r.eff_privacy = 'live' then r.raw_speed else null end as speed_kmh,
    case when r.eff_privacy = 'live' then r.raw_heading else null end as heading,
    case
      when r.eff_privacy = 'live' then r.raw_activity
      else 'still'::activity_type_enum
    end as activity_type,
    r.raw_battery as battery_level,
    r.raw_charging as is_charging,
    case
      when r.eff_privacy = 'frozen' then coalesce(r.frozen_at, r.raw_updated_at)
      else r.raw_updated_at
    end as updated_at,
    r.shared_room_id as shared_trip_room_id
  from resolved r;
end;
$$;

-- =============================================================================
-- CAC HAM RPC CHO M1: Upsert vi tri PostGIS & Ket ban 2 chieu
-- =============================================================================

create or replace function public.upsert_live_location(
  p_lat double precision,
  p_lng double precision,
  p_speed_kmh real default 0,
  p_heading real default null,
  p_accuracy_m real default null,
  p_activity_type activity_type_enum default 'still',
  p_battery_level smallint default null,
  p_is_charging boolean default false
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  insert into public.live_locations (
    user_id, location, speed_kmh, heading, accuracy_m,
    activity_type, battery_level, is_charging, updated_at
  )
  values (
    me,
    ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography,
    greatest(0, least(coalesce(p_speed_kmh, 0), 400)),
    case when p_heading is not null and p_heading >= 0 and p_heading < 360 then p_heading else null end,
    p_accuracy_m,
    coalesce(p_activity_type, 'still'),
    case when p_battery_level between 0 and 100 then p_battery_level else null end,
    coalesce(p_is_charging, false),
    now()
  )
  on conflict (user_id) do update set
    location = excluded.location,
    speed_kmh = excluded.speed_kmh,
    heading = excluded.heading,
    accuracy_m = excluded.accuracy_m,
    activity_type = excluded.activity_type,
    battery_level = excluded.battery_level,
    is_charging = excluded.is_charging,
    updated_at = now();
end;
$$;

create or replace function public.accept_friend_request(p_requester_id uuid)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  -- Cap nhat loi moi tu requester -> me thanh accepted
  update public.friendships
  set status = 'accepted', updated_at = now()
  where user_id = p_requester_id
    and friend_id = me
    and status = 'pending';

  if not found then
    raise exception 'Friend request not found';
  end if;

  -- Tao chieu nguoc lai me -> requester de 2 ben cung thay nhau & tu chinh privacy rieng
  insert into public.friendships (user_id, friend_id, status, custom_privacy)
  values (me, p_requester_id, 'accepted', 'default')
  on conflict (user_id, friend_id) do update
  set status = 'accepted', updated_at = now();
end;
$$;

create or replace function public.remove_friendship(p_target_id uuid)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  delete from public.friendships
  where (user_id = me and friend_id = p_target_id)
     or (user_id = p_target_id and friend_id = me);
end;
$$;

-- =============================================================================
-- 8. GHI CHU CRON JOBS (Cau hinh bang pg_cron tren Supabase)
-- =============================================================================
-- 1) Moi 15 phut: Tu dong dong cac Trip Room khong hoat dong > 24h
--    update public.trip_rooms set status = 'ended', ended_at = now()
--    where status = 'active' and last_activity_at < now() - interval '24 hours';
--
-- 2) Moi 1 gio: Xoa location_breadcrumbs cu hon 2 gio (khong thuoc Trip Room active)
--    delete from public.location_breadcrumbs
--    where trip_room_id is null and recorded_at < now() - interval '2 hours';
--
-- 3) Moi 1 gio: Xoa trip_waypoints da het han
--    delete from public.trip_waypoints where expires_at < now();

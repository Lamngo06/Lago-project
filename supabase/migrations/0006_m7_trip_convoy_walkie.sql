-- =============================================================================
-- LAGO M7 Migration: Trip / Convoy Mode, Quick Waypoints & Walkie-Talkie Storage
-- Chay trong 1 tab "New query" TRONG HOAN TOAN tren Supabase SQL Editor
-- =============================================================================

-- 1. Tao Storage Bucket "voice-notes" cho bo dam Walkie-Talkie (5-10s)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'voice-notes',
  'voice-notes',
  true,
  2097152, -- 2MB max (du cho 10s AAC/M4A ~80-150KB)
  array['audio/mp4', 'audio/m4a', 'audio/aac', 'audio/mpeg', 'audio/x-m4a', 'application/octet-stream']
)
on conflict (id) do update set
  public = true,
  file_size_limit = 2097152;

drop policy if exists "voice_notes_public_read" on storage.objects;
create policy "voice_notes_public_read" on storage.objects
  for select to public
  using (bucket_id = 'voice-notes');

drop policy if exists "voice_notes_auth_upload_own" on storage.objects;
create policy "voice_notes_auth_upload_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'voice-notes'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 2. Ham sinh ma PIN 6 ky tu de doc (bo 0/O/1/I)
create or replace function public.generate_trip_code()
returns text
language plpgsql
as $$
declare
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code text := '';
  i int;
begin
  for i in 1..6 loop
    code := code || substr(alphabet, floor(random() * length(alphabet) + 1)::int, 1);
  end loop;
  return code;
end;
$$;

-- 3. RPC: Tao phong Trip / Convoy moi
create or replace function public.create_trip_room(
  p_title text default 'Chuyến đi mới',
  p_separation_alert_m integer default 2000
)
returns table (
  id uuid,
  room_code text,
  title text,
  host_id uuid,
  status trip_room_status_enum,
  separation_alert_m integer,
  started_at timestamptz,
  last_activity_at timestamptz
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  me uuid := auth.uid();
  new_code text;
  new_room_id uuid;
  attempts int := 0;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  -- Roi cac phong cu dang active cua user nay truoc khi lap phong moi
  update public.trip_members
  set left_at = now()
  where user_id = me and left_at is null;

  -- Sinh ma PIN 6 ky tu khong trung
  loop
    attempts := attempts + 1;
    new_code := public.generate_trip_code();
    exit when not exists (select 1 from public.trip_rooms where trip_rooms.room_code = new_code);
    if attempts > 15 then
      raise exception 'Could not generate unique room code';
    end if;
  end loop;

  insert into public.trip_rooms (room_code, title, host_id, status, separation_alert_m)
  values (
    new_code,
    coalesce(nullif(trim(p_title), ''), 'Chuyến đi mới'),
    me,
    'active',
    greatest(300, least(coalesce(p_separation_alert_m, 2000), 20000))
  )
  returning trip_rooms.id into new_room_id;

  insert into public.trip_members (room_id, user_id, role)
  values (new_room_id, me, 'host')
  on conflict (room_id, user_id) do update set
    role = 'host',
    left_at = null,
    joined_at = now();

  return query
  select tr.id, tr.room_code, tr.title, tr.host_id, tr.status,
         tr.separation_alert_m, tr.started_at, tr.last_activity_at
  from public.trip_rooms tr
  where tr.id = new_room_id;
end;
$$;

-- 4. RPC: Tham gia phong bang ma PIN 6 ky tu hoac QR (KHONG can ket ban vinh vien)
create or replace function public.join_trip_room_by_code(p_room_code text)
returns table (
  id uuid,
  room_code text,
  title text,
  host_id uuid,
  status trip_room_status_enum,
  separation_alert_m integer,
  started_at timestamptz,
  last_activity_at timestamptz
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  me uuid := auth.uid();
  clean_code text := upper(regexp_replace(trim(p_room_code), '[^A-Za-z0-9]', '', 'g'));
  target_room record;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  -- Tu dong dong cac phong qua 24h khong hoat dong
  update public.trip_rooms
  set status = 'ended', ended_at = now()
  where trip_rooms.status = 'active'
    and trip_rooms.last_activity_at < now() - interval '24 hours';

  select * into target_room
  from public.trip_rooms tr
  where tr.room_code = clean_code
    and tr.status = 'active'
  limit 1;

  if target_room.id is null then
    raise exception 'Không tìm thấy chuyến đi đang hoạt động với mã %', clean_code;
  end if;

  -- Roi phong khac neu dang tham gia
  update public.trip_members
  set left_at = now()
  where user_id = me and room_id <> target_room.id and left_at is null;

  insert into public.trip_members (room_id, user_id, role, left_at)
  values (
    target_room.id,
    me,
    case when target_room.host_id = me then 'host' else 'member' end,
    null
  )
  on conflict (room_id, user_id) do update set
    left_at = null,
    joined_at = now();

  update public.trip_rooms
  set last_activity_at = now()
  where trip_rooms.id = target_room.id;

  return query
  select tr.id, tr.room_code, tr.title, tr.host_id, tr.status,
         tr.separation_alert_m, tr.started_at, tr.last_activity_at
  from public.trip_rooms tr
  where tr.id = target_room.id;
end;
$$;

-- 5. RPC: Lay thong tin phong Trip dang tham gia + danh sach thanh vien & Quick Waypoints
create or replace function public.get_my_active_trip()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  me uuid := auth.uid();
  active_room record;
  members_json jsonb;
  waypoints_json jsonb;
begin
  if me is null then
    return null;
  end if;

  -- Auto-expire phong > 24h khong hoat dong
  update public.trip_rooms
  set status = 'ended', ended_at = now()
  where status = 'active' and last_activity_at < now() - interval '24 hours';

  select tr.* into active_room
  from public.trip_members tm
  join public.trip_rooms tr on tr.id = tm.room_id
  where tm.user_id = me
    and tm.left_at is null
    and tr.status = 'active'
  order by tm.joined_at desc
  limit 1;

  if active_room.id is null then
    return null;
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'user_id', tm.user_id,
      'role', tm.role,
      'display_name', u.display_name,
      'username', u.username,
      'joined_at', tm.joined_at
    ) order by (tm.role = 'host') desc, tm.joined_at asc
  ), '[]'::jsonb)
  into members_json
  from public.trip_members tm
  join public.users u on u.id = tm.user_id
  where tm.room_id = active_room.id
    and tm.left_at is null;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', tw.id,
      'room_id', tw.room_id,
      'creator_id', tw.creator_id,
      'creator_name', u.display_name,
      'waypoint_type', tw.waypoint_type,
      'note', tw.note,
      'lat', ST_Y(tw.location::geometry),
      'lng', ST_X(tw.location::geometry),
      'created_at', tw.created_at,
      'expires_at', tw.expires_at
    ) order by tw.created_at desc
  ), '[]'::jsonb)
  into waypoints_json
  from public.trip_waypoints tw
  join public.users u on u.id = tw.creator_id
  where tw.room_id = active_room.id
    and tw.expires_at > now();

  return jsonb_build_object(
    'room', jsonb_build_object(
      'id', active_room.id,
      'room_code', active_room.room_code,
      'title', active_room.title,
      'host_id', active_room.host_id,
      'status', active_room.status,
      'separation_alert_m', active_room.separation_alert_m,
      'started_at', active_room.started_at,
      'last_activity_at', active_room.last_activity_at
    ),
    'members', members_json,
    'waypoints', waypoints_json
  );
end;
$$;

-- 6. RPC: Tha Quick Waypoint (Tram xang, Quan nghi, Duong xau, Ket xe)
create or replace function public.add_trip_waypoint(
  p_room_id uuid,
  p_type waypoint_type_enum,
  p_lat double precision,
  p_lng double precision,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  me uuid := auth.uid();
  new_id uuid;
  creator_display text;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  if not exists (
    select 1 from public.trip_members tm
    join public.trip_rooms tr on tr.id = tm.room_id
    where tm.room_id = p_room_id
      and tm.user_id = me
      and tm.left_at is null
      and tr.status = 'active'
  ) then
    raise exception 'Bạn không còn trong chuyến đi đang hoạt động này.';
  end if;

  insert into public.trip_waypoints (room_id, creator_id, waypoint_type, note, location)
  values (
    p_room_id,
    me,
    p_type,
    nullif(trim(coalesce(p_note, '')), ''),
    ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography
  )
  returning id into new_id;

  update public.trip_rooms
  set last_activity_at = now()
  where id = p_room_id;

  select display_name into creator_display from public.users where id = me;

  return jsonb_build_object(
    'id', new_id,
    'room_id', p_room_id,
    'creator_id', me,
    'creator_name', coalesce(creator_display, 'Thành viên'),
    'waypoint_type', p_type,
    'note', nullif(trim(coalesce(p_note, '')), ''),
    'lat', p_lat,
    'lng', p_lng,
    'created_at', now(),
    'expires_at', now() + interval '3 hours'
  );
end;
$$;

-- 7. RPC: Roi doan hoac Truong doan Ket thuc & tu giai tan phong
create or replace function public.leave_or_end_trip_room(
  p_room_id uuid,
  p_end_for_all boolean default false
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  me uuid := auth.uid();
  is_host boolean;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  select (host_id = me) into is_host
  from public.trip_rooms
  where id = p_room_id;

  if p_end_for_all and coalesce(is_host, false) then
    update public.trip_rooms
    set status = 'ended', ended_at = now()
    where id = p_room_id;

    update public.trip_members
    set left_at = now()
    where room_id = p_room_id and left_at is null;
  else
    update public.trip_members
    set left_at = now()
    where room_id = p_room_id and user_id = me;
  end if;
end;
$$;

grant execute on function public.create_trip_room(text, integer) to authenticated;
grant execute on function public.join_trip_room_by_code(text) to authenticated;
grant execute on function public.get_my_active_trip() to authenticated;
grant execute on function public.add_trip_waypoint(uuid, waypoint_type_enum, double precision, double precision, text) to authenticated;
grant execute on function public.leave_or_end_trip_room(uuid, boolean) to authenticated;

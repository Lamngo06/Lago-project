-- =============================================================================
-- LAGO Migration 0009: Google My Maps Sync cho phong Lap doan (Trip Room)
-- Chay trong 1 tab "New query" TRONG HOAN TOAN tren Supabase SQL Editor
-- =============================================================================

-- 1. Them cot luu du lieu cung duong & diem dung dong bo tu Google My Maps
alter table public.trip_rooms
  add column if not exists custom_map_data jsonb;

-- 2. RPC: Truong doan dong bo (hoac go) ban do Google My Maps cho ca doan
create or replace function public.set_trip_custom_map(
  p_room_id uuid,
  p_custom_map jsonb
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Not authenticated'; end if;

  if not exists (
    select 1 from public.trip_rooms
    where id = p_room_id and host_id = me and status = 'active'
  ) then
    raise exception 'Chỉ trưởng đoàn mới được đồng bộ Google My Maps cho cả đoàn.';
  end if;

  update public.trip_rooms
  set
    custom_map_data = p_custom_map,
    last_activity_at = now()
  where id = p_room_id;
end;
$$;

-- 3. Cap nhat get_my_active_trip(): tra them custom_map trong object room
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
  dest_json jsonb := null;
begin
  if me is null then return null; end if;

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

  if active_room.id is null then return null; end if;

  if active_room.destination_location is not null then
    dest_json := jsonb_build_object(
      'name', coalesce(active_room.destination_name, 'Điểm tập kết'),
      'lat', ST_Y(active_room.destination_location::geometry),
      'lng', ST_X(active_room.destination_location::geometry)
    );
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'user_id', tm.user_id,
      'role', tm.role,
      'display_name', u.display_name,
      'username', u.username,
      'sos_active', tm.sos_active,
      'sos_note', tm.sos_note,
      'sos_at', tm.sos_at,
      'joined_at', tm.joined_at
    ) order by (tm.role = 'host') desc, (tm.role = 'sweep') desc, tm.joined_at asc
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
      'destination', dest_json,
      'custom_map', active_room.custom_map_data,
      'started_at', active_room.started_at,
      'last_activity_at', active_room.last_activity_at
    ),
    'members', members_json,
    'waypoints', waypoints_json
  );
end;
$$;

grant execute on function public.set_trip_custom_map(uuid, jsonb) to authenticated;
grant execute on function public.get_my_active_trip() to authenticated;

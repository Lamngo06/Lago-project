-- =============================================================================
-- LAGO Migration 0008: Convoy Pro (Lead/Sweep, SOS, Meetup Destination, Group Recap)
-- Chay trong 1 tab "New query" TRONG HOAN TOAN tren Supabase SQL Editor
-- =============================================================================

-- 1. Mo rong vai tro thanh vien doan: them 'sweep' (Chot doan) + co SOS ho tro
alter table public.trip_members
  drop constraint if exists trip_members_role_check;

alter table public.trip_members
  add constraint trip_members_role_check check (role in ('host', 'sweep', 'member'));

alter table public.trip_members
  add column if not exists sos_active boolean not null default false,
  add column if not exists sos_note text,
  add column if not exists sos_at timestamptz;

-- 2. Them Diem tap ket / Dich den chung cho phong Trip Room
alter table public.trip_rooms
  add column if not exists destination_name text,
  add column if not exists destination_location geography(Point, 4326);

-- 3. RPC: Truong doan chi dinh Chot doan (Sweep)
create or replace function public.set_trip_sweep(
  p_room_id uuid,
  p_target_user_id uuid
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
    raise exception 'Chỉ trưởng đoàn mới được chỉ định Chốt đoàn (Sweep).';
  end if;

  -- Ha chot doan cu ve member
  update public.trip_members
  set role = 'member'
  where room_id = p_room_id and role = 'sweep';

  -- Gan chot doan moi (neu khong phai host)
  update public.trip_members
  set role = 'sweep'
  where room_id = p_room_id
    and user_id = p_target_user_id
    and role <> 'host'
    and left_at is null;

  update public.trip_rooms set last_activity_at = now() where id = p_room_id;
end;
$$;

-- 4. RPC: Truong doan dat / xoa Diem tap ket (Meetup Destination) cho ca doan
create or replace function public.set_trip_destination(
  p_room_id uuid,
  p_name text,
  p_lat double precision,
  p_lng double precision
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
    raise exception 'Chỉ trưởng đoàn mới được đặt Điểm tập kết chung.';
  end if;

  if p_lat is null or p_lng is null then
    update public.trip_rooms
    set destination_name = null, destination_location = null, last_activity_at = now()
    where id = p_room_id;
  else
    update public.trip_rooms
    set
      destination_name = coalesce(nullif(trim(p_name), ''), 'Điểm tập kết đoàn'),
      destination_location = ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography,
      last_activity_at = now()
    where id = p_room_id;
  end if;
end;
$$;

-- 5. RPC: Bat / tat nut SOS nhe (Hong xe / Can ho tro)
create or replace function public.toggle_trip_sos(
  p_room_id uuid,
  p_active boolean,
  p_note text default null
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

  update public.trip_members
  set
    sos_active = coalesce(p_active, false),
    sos_note = case when p_active then coalesce(nullif(trim(p_note), ''), 'Cần hỗ trợ / Kiểm tra xe') else null end,
    sos_at = case when p_active then now() else null end
  where room_id = p_room_id and user_id = me and left_at is null;

  update public.trip_rooms set last_activity_at = now() where id = p_room_id;
end;
$$;

-- 6. Nang cap get_my_active_trip(): tra them destination & thong tin sweep/SOS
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
      'started_at', active_room.started_at,
      'last_activity_at', active_room.last_activity_at
    ),
    'members', members_json,
    'waypoints', waypoints_json
  );
end;
$$;

-- 7. Nang cap get_my_trip_recaps(): tra them member_count (so xe tham gia doan)
create or replace function public.get_my_trip_recaps()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  me uuid := auth.uid();
  result_json jsonb;
begin
  if me is null then return '[]'::jsonb; end if;

  select coalesce(jsonb_agg(item order by started_at desc), '[]'::jsonb)
  into result_json
  from (
    select
      tr.started_at,
      jsonb_build_object(
        'id', tr.id,
        'title', coalesce(tr.title, 'Hành trình Lago'),
        'trip_room_id', tr.trip_room_id,
        'member_count', case
          when tr.trip_room_id is not null then (
            select count(*)::int from public.trip_members tm where tm.room_id = tr.trip_room_id
          )
          else 1
        end,
        'distance_km', tr.distance_km,
        'max_speed_kmh', tr.max_speed_kmh,
        'avg_speed_kmh', tr.avg_speed_kmh,
        'duration_sec', tr.duration_sec,
        'started_at', tr.started_at,
        'ended_at', tr.ended_at,
        'route_coords', (ST_AsGeoJSON(tr.route_line::geometry)::jsonb)->'coordinates',
        'photos', coalesce((
          select jsonb_agg(
            jsonb_build_object(
              'id', gp.id,
              'image_url', gp.image_url,
              'thumb_url', gp.thumb_url,
              'lat', ST_Y(gp.location::geometry),
              'lng', ST_X(gp.location::geometry),
              'speed_at_capture', gp.speed_at_capture,
              'location_name', gp.location_name,
              'created_at', gp.created_at
            ) order by gp.created_at asc
          )
          from public.geo_photos gp
          where (
            (tr.trip_room_id is not null and gp.trip_room_id = tr.trip_room_id)
            or (
              gp.sender_id = me
              and gp.created_at between tr.started_at - interval '10 minutes'
                                    and tr.ended_at + interval '10 minutes'
            )
          )
        ), '[]'::jsonb)
      ) as item
    from public.trip_recaps tr
    where tr.user_id = me
    order by tr.started_at desc
    limit 25
  ) sub;

  return result_json;
end;
$$;

grant execute on function public.set_trip_sweep(uuid, uuid) to authenticated;
grant execute on function public.set_trip_destination(uuid, text, double precision, double precision) to authenticated;
grant execute on function public.toggle_trip_sos(uuid, boolean, text) to authenticated;
grant execute on function public.get_my_active_trip() to authenticated;
grant execute on function public.get_my_trip_recaps() to authenticated;

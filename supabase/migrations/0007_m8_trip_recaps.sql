-- =============================================================================
-- LAGO M8 Migration: Trip Recaps (Nhat ky hanh trinh & The tong ket 9:16)
-- Chay trong 1 tab "New query" TRONG HOAN TOAN tren Supabase SQL Editor
-- =============================================================================

-- 1. RPC: Luu mot The hanh trinh (Trip Recap) tu danh sach toa do & thong so
create or replace function public.save_trip_recap(
  p_title text,
  p_points jsonb, -- Array of [lng, lat]
  p_distance_km real,
  p_max_speed_kmh real,
  p_avg_speed_kmh real,
  p_duration_sec integer,
  p_started_at timestamptz,
  p_ended_at timestamptz,
  p_trip_room_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  me uuid := auth.uid();
  line_geom geometry;
  new_id uuid;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  if p_points is null or jsonb_typeof(p_points) <> 'array' or jsonb_array_length(p_points) < 2 then
    raise exception 'Cần ít nhất 2 tọa độ để tạo cung đường Trip Recap.';
  end if;

  select ST_MakeLine(
    ST_SetSRID(ST_MakePoint((pt->>0)::double precision, (pt->>1)::double precision), 4326)
    order by ord
  )
  into line_geom
  from jsonb_array_elements(p_points) with ordinality as t(pt, ord);

  -- Rut gon polyline nhe dung luong (~10m tolerance)
  line_geom := ST_SimplifyPreserveTopology(line_geom, 0.0001);

  insert into public.trip_recaps (
    user_id, trip_room_id, title, route_line,
    distance_km, max_speed_kmh, avg_speed_kmh, duration_sec,
    started_at, ended_at
  )
  values (
    me,
    p_trip_room_id,
    coalesce(nullif(trim(p_title), ''), 'Hành trình Lago'),
    line_geom::geography,
    greatest(0, coalesce(p_distance_km, 0)),
    greatest(0, coalesce(p_max_speed_kmh, 0)),
    greatest(0, coalesce(p_avg_speed_kmh, 0)),
    greatest(0, coalesce(p_duration_sec, 0)),
    coalesce(p_started_at, now() - interval '30 minutes'),
    coalesce(p_ended_at, now())
  )
  returning id into new_id;

  return new_id;
end;
$$;

-- 2. RPC: Lay danh sach Trip Recaps cua user kem toa do cung duong & anh Geo-Photo chup trong chuyen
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
  if me is null then
    return '[]'::jsonb;
  end if;

  select coalesce(jsonb_agg(item order by started_at desc), '[]'::jsonb)
  into result_json
  from (
    select
      tr.started_at,
      jsonb_build_object(
        'id', tr.id,
        'title', coalesce(tr.title, 'Hành trình Lago'),
        'trip_room_id', tr.trip_room_id,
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

-- 3. RPC: Xoa mot Trip Recap cua ban than
create or replace function public.delete_trip_recap(p_recap_id uuid)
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

  delete from public.trip_recaps
  where id = p_recap_id and user_id = me;
end;
$$;

grant execute on function public.save_trip_recap(text, jsonb, real, real, real, integer, timestamptz, timestamptz, uuid) to authenticated;
grant execute on function public.get_my_trip_recaps() to authenticated;
grant execute on function public.delete_trip_recap(uuid) to authenticated;

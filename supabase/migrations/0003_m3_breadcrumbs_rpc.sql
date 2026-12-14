-- =============================================================================
-- LAGO M3 Migration: Batch Breadcrumbs (Offline Buffer) & Privacy-safe Trail Read
-- Chay trong 1 tab "New query" TRONG HOAN TOAN tren Supabase SQL Editor
-- =============================================================================

-- 1. Luu hang loat diem Breadcrumb (phuc vu gom batch tiet kiem pin & dong bo offline)
create or replace function public.insert_breadcrumbs_batch(p_points jsonb)
returns integer
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  me uuid := auth.uid();
  inserted_count integer := 0;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  if p_points is null or jsonb_typeof(p_points) <> 'array' then
    return 0;
  end if;

  insert into public.location_breadcrumbs (user_id, trip_room_id, location, speed_kmh, recorded_at)
  select
    me,
    case
      when (elem->>'trip_room_id') is not null and (elem->>'trip_room_id') <> ''
        then (elem->>'trip_room_id')::uuid
      else null
    end,
    ST_SetSRID(
      ST_MakePoint((elem->>'lng')::double precision, (elem->>'lat')::double precision),
      4326
    )::geography,
    greatest(0, least(coalesce((elem->>'speed_kmh')::real, 0), 400)),
    coalesce((elem->>'recorded_at')::timestamptz, now())
  from jsonb_array_elements(p_points) as elem
  where (elem->>'lat') is not null and (elem->>'lng') is not null;

  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$$;

-- 2. Lay vet duong di 1-2h gan nhat cua ban than va ban be dang o che do LIVE
-- (TUYET DOI KHONG tra vet duong cua nguoi dang bat Blurred hoac Frozen!)
create or replace function public.get_recent_breadcrumbs(p_hours real default 2)
returns table (
  user_id uuid,
  lat double precision,
  lng double precision,
  speed_kmh real,
  recorded_at timestamptz
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  viewer_id uuid := auth.uid();
  cutoff timestamptz := now() - make_interval(mins => greatest(10, least(round(p_hours * 60)::int, 720)));
begin
  if viewer_id is null then
    return;
  end if;

  return query
  with visible_live_users as (
    select viewer_id as uid
    union
    select f.user_id as uid
    from public.friendships f
    join public.users u on u.id = f.user_id
    where f.friend_id = viewer_id
      and f.status = 'accepted'
      and (
        (f.custom_privacy = 'default' and u.privacy_mode = 'live')
        or f.custom_privacy = 'live'
      )
    union
    select distinct tm2.user_id as uid
    from public.trip_members tm1
    join public.trip_rooms tr on tr.id = tm1.room_id and tr.status = 'active'
    join public.trip_members tm2 on tm2.room_id = tm1.room_id and tm2.left_at is null
    where tm1.user_id = viewer_id
      and tm1.left_at is null
  )
  select
    lb.user_id,
    ST_Y(lb.location::geometry) as lat,
    ST_X(lb.location::geometry) as lng,
    lb.speed_kmh,
    lb.recorded_at
  from public.location_breadcrumbs lb
  join visible_live_users v on v.uid = lb.user_id
  where lb.recorded_at >= cutoff
  order by lb.user_id, lb.recorded_at asc;
end;
$$;

grant execute on function public.insert_breadcrumbs_batch(jsonb) to authenticated;
grant execute on function public.get_recent_breadcrumbs(real) to authenticated;

-- =============================================================================
-- LAGO M4 Migration: Supabase Storage Bucket & Geo-Photo RPCs (24h Map Pins)
-- Chay trong 1 tab "New query" TRONG HOAN TOAN tren Supabase SQL Editor
-- =============================================================================

-- 1. Tao Storage Bucket "geo-photos" (public read, chi user da dang nhap duoc upload)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'geo-photos',
  'geo-photos',
  true,
  5242880, -- 5MB max
  array['image/jpeg', 'image/webp', 'image/png']
)
on conflict (id) do update set
  public = true,
  file_size_limit = 5242880;

-- Storage RLS Policies (idempotent)
drop policy if exists "geo_photos_public_read" on storage.objects;
create policy "geo_photos_public_read" on storage.objects
  for select to public
  using (bucket_id = 'geo-photos');

drop policy if exists "geo_photos_auth_upload_own" on storage.objects;
create policy "geo_photos_auth_upload_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'geo-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "geo_photos_auth_delete_own" on storage.objects;
create policy "geo_photos_auth_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'geo-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 2. RPC: Tao ban ghi Geo-Photo moi voi toa do PostGIS & han 24h
create or replace function public.create_geo_photo(
  p_image_url text,
  p_thumb_url text,
  p_lat double precision,
  p_lng double precision,
  p_speed_at_capture real default null,
  p_location_name text default null,
  p_show_telemetry boolean default true,
  p_trip_room_id uuid default null
)
returns table (
  id uuid,
  sender_id uuid,
  sender_name text,
  sender_username text,
  image_url text,
  thumb_url text,
  lat double precision,
  lng double precision,
  speed_at_capture real,
  location_name text,
  show_telemetry boolean,
  created_at timestamptz,
  expires_at timestamptz,
  reactions jsonb
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  me uuid := auth.uid();
  new_id uuid;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  insert into public.geo_photos (
    sender_id, trip_room_id, image_url, thumb_url,
    location, speed_at_capture, location_name, show_telemetry
  )
  values (
    me,
    p_trip_room_id,
    p_image_url,
    p_thumb_url,
    ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography,
    case when p_show_telemetry then p_speed_at_capture else null end,
    p_location_name,
    coalesce(p_show_telemetry, true)
  )
  returning geo_photos.id into new_id;

  return query
  select
    gp.id,
    gp.sender_id,
    u.display_name as sender_name,
    u.username as sender_username,
    gp.image_url,
    gp.thumb_url,
    ST_Y(gp.location::geometry) as lat,
    ST_X(gp.location::geometry) as lng,
    gp.speed_at_capture,
    gp.location_name,
    gp.show_telemetry,
    gp.created_at,
    gp.expires_at,
    '{}'::jsonb as reactions
  from public.geo_photos gp
  join public.users u on u.id = gp.sender_id
  where gp.id = new_id;
end;
$$;

-- 3. RPC: Lay danh sach Geo-Photo con han (24h) cua minh, ban be & cung Trip Room
create or replace function public.get_visible_geo_photos()
returns table (
  id uuid,
  sender_id uuid,
  sender_name text,
  sender_username text,
  image_url text,
  thumb_url text,
  lat double precision,
  lng double precision,
  speed_at_capture real,
  location_name text,
  show_telemetry boolean,
  created_at timestamptz,
  expires_at timestamptz,
  reactions jsonb
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  viewer_id uuid := auth.uid();
begin
  if viewer_id is null then
    return;
  end if;

  return query
  with visible_photos as (
    select gp.*
    from public.geo_photos gp
    where gp.expires_at > now()
      and (
        gp.sender_id = viewer_id
        or exists (
          select 1 from public.friendships f
          where f.user_id = gp.sender_id
            and f.friend_id = viewer_id
            and f.status = 'accepted'
        )
        or (
          gp.trip_room_id is not null
          and exists (
            select 1 from public.trip_members tm
            where tm.room_id = gp.trip_room_id
              and tm.user_id = viewer_id
          )
        )
      )
    order by gp.created_at desc
    limit 60
  ),
  reaction_counts as (
    select
      pr.photo_id,
      jsonb_object_agg(pr.emoji, pr.cnt) as counts
    from (
      select photo_id, emoji, count(*)::int as cnt
      from public.photo_reactions
      where photo_id in (select vp.id from visible_photos vp)
      group by photo_id, emoji
    ) pr
    group by pr.photo_id
  )
  select
    vp.id,
    vp.sender_id,
    u.display_name as sender_name,
    u.username as sender_username,
    vp.image_url,
    vp.thumb_url,
    ST_Y(vp.location::geometry) as lat,
    ST_X(vp.location::geometry) as lng,
    vp.speed_at_capture,
    vp.location_name,
    vp.show_telemetry,
    vp.created_at,
    vp.expires_at,
    coalesce(rc.counts, '{}'::jsonb) as reactions
  from visible_photos vp
  join public.users u on u.id = vp.sender_id
  left join reaction_counts rc on rc.photo_id = vp.id
  order by vp.created_at desc;
end;
$$;

-- 4. RPC: Tha / bo cam xuc nhanh 1 cham tren Geo-Photo
create or replace function public.toggle_photo_reaction(
  p_photo_id uuid,
  p_emoji text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  me uuid := auth.uid();
  existed boolean;
  result_counts jsonb;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  select exists(
    select 1 from public.photo_reactions
    where photo_id = p_photo_id and user_id = me and emoji = p_emoji
  ) into existed;

  if existed then
    delete from public.photo_reactions
    where photo_id = p_photo_id and user_id = me and emoji = p_emoji;
  else
    insert into public.photo_reactions (photo_id, user_id, emoji)
    values (p_photo_id, me, p_emoji);
  end if;

  select coalesce(jsonb_object_agg(emoji, cnt), '{}'::jsonb)
  into result_counts
  from (
    select emoji, count(*)::int as cnt
    from public.photo_reactions
    where photo_id = p_photo_id
    group by emoji
  ) sub;

  return result_counts;
end;
$$;

grant execute on function public.create_geo_photo(text, text, double precision, double precision, real, text, boolean, uuid) to authenticated;
grant execute on function public.get_visible_geo_photos() to authenticated;
grant execute on function public.toggle_photo_reaction(uuid, text) to authenticated;

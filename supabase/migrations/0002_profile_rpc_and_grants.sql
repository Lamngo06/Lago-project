-- =============================================================================
-- LAGO M1 Patch: Cap quyen GRANT & ham RPC tao profile an toan (fix 42501)
-- Chi chay file nay trong 1 tab "New query" TRONG HOAN TOAN tren Supabase SQL Editor
-- =============================================================================

grant usage on schema public to authenticated, anon;
grant select, insert, update, delete on table
  public.users,
  public.friendships,
  public.live_locations,
  public.location_breadcrumbs,
  public.geo_photos,
  public.photo_reactions,
  public.trip_rooms,
  public.trip_members,
  public.trip_waypoints,
  public.trip_recaps,
  public.device_tokens
to authenticated;

drop policy if exists "users_insert_self" on public.users;
create policy "users_insert_self" on public.users
  for insert to authenticated
  with check (auth.uid() = id);

drop policy if exists "users_update_self" on public.users;
create policy "users_update_self" on public.users
  for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

create or replace function public.create_my_profile(
  p_username text,
  p_display_name text
)
returns table (
  id uuid,
  username text,
  display_name text,
  avatar_url text,
  privacy_mode privacy_mode_enum,
  frozen_at timestamptz
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  me uuid := auth.uid();
  clean_username text := lower(trim(p_username));
  clean_display text := trim(p_display_name);
begin
  if me is null then
    raise exception 'Phien dang nhap khong hop le (auth.uid is null). Hay dang xuat va dang nhap lai.';
  end if;

  if char_length(clean_username) < 3 or char_length(clean_username) > 24 then
    raise exception 'Username phai tu 3 den 24 ky tu.';
  end if;

  if clean_display = '' then
    clean_display := clean_username;
  end if;

  insert into public.users (id, username, display_name, privacy_mode)
  values (me, clean_username, clean_display, 'live')
  on conflict on constraint users_pkey do update set
    username = excluded.username,
    display_name = excluded.display_name,
    updated_at = now();

  return query
  select u.id, u.username, u.display_name, u.avatar_url, u.privacy_mode, u.frozen_at
  from public.users u
  where u.id = me;
end;
$$;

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
  if me is null then raise exception 'Not authenticated'; end if;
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
  if me is null then raise exception 'Not authenticated'; end if;
  update public.friendships
  set status = 'accepted', updated_at = now()
  where user_id = p_requester_id and friend_id = me and status = 'pending';
  if not found then raise exception 'Friend request not found'; end if;
  insert into public.friendships (user_id, friend_id, status, custom_privacy)
  values (me, p_requester_id, 'accepted', 'default')
  on conflict (user_id, friend_id) do update set status = 'accepted', updated_at = now();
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
  if me is null then raise exception 'Not authenticated'; end if;
  delete from public.friendships
  where (user_id = me and friend_id = p_target_id)
     or (user_id = p_target_id and friend_id = me);
end;
$$;

grant execute on function public.create_my_profile(text, text) to authenticated;
grant execute on function public.get_visible_locations() to authenticated;
grant execute on function public.upsert_live_location(
  double precision, double precision, real, real, real, activity_type_enum, smallint, boolean
) to authenticated;
grant execute on function public.accept_friend_request(uuid) to authenticated;
grant execute on function public.remove_friendship(uuid) to authenticated;

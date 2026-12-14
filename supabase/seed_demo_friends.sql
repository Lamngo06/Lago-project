-- =============================================================================
-- LAGO — Script tao 3 ban be mau de test M1/M2 tren 1 dien thoai
-- Huong dan:
--   1. Dang ky tai khoan cua ban tren app Lago va tao @username truoc.
--   2. Copy toan bo file nay dan vao Supabase SQL Editor -> bam Run.
--   3. Bam "↻ Lam moi" tren app Lago -> thay ngay 3 ban be mau!
-- =============================================================================

do $$
declare
  u_minh_anh uuid := '11111111-1111-4111-8111-111111111101';
  u_hai_dang uuid := '11111111-1111-4111-8111-111111111102';
  u_tuan_kiet uuid := '11111111-1111-4111-8111-111111111103';
  real_user record;
begin
  -- 1. Tao 3 auth.users mau (password deu la 123456)
  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, confirmation_token, recovery_token,
    email_change_token_new, email_change,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  )
  values
    (
      u_minh_anh, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'minhanh@lago.demo', extensions.crypt('123456', extensions.gen_salt('bf')),
      now(), '', '', '', '',
      '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
    ),
    (
      u_hai_dang, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'haidang@lago.demo', extensions.crypt('123456', extensions.gen_salt('bf')),
      now(), '', '', '', '',
      '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
    ),
    (
      u_tuan_kiet, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'tuankiet@lago.demo', extensions.crypt('123456', extensions.gen_salt('bf')),
      now(), '', '', '', '',
      '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
    )
  on conflict (id) do nothing;

  -- 2. Tao profile public.users voi 3 che do khac nhau (Live & Blurred)
  insert into public.users (id, username, display_name, privacy_mode)
  values
    (u_minh_anh, 'minh_anh', 'Minh Anh', 'live'),
    (u_hai_dang, 'hai_dang', 'Hải Đăng', 'live'),
    (u_tuan_kiet, 'tuan_kiet', 'Tuấn Kiệt', 'blurred')
  on conflict (id) do update set
    display_name = excluded.display_name,
    privacy_mode = excluded.privacy_mode;

  -- 3. Gan vi tri gia lap quanh Quan 1 / Thu Thiem (TP.HCM)
  insert into public.live_locations (
    user_id, location, speed_kmh, heading, accuracy_m,
    activity_type, battery_level, is_charging, updated_at
  )
  values
    -- Minh Anh: dang chay 44 km/h gan Cau Thu Thiem
    (
      u_minh_anh,
      extensions.ST_SetSRID(extensions.ST_MakePoint(106.7125, 10.7862), 4326)::extensions.geography,
      44, 75, 8, 'riding', 78, false, now()
    ),
    -- Hai Dang: dang chay toc do cao 68 km/h tren Mai Chi Tho
    (
      u_hai_dang,
      extensions.ST_SetSRID(extensions.ST_MakePoint(106.7310, 10.7785), 4326)::extensions.geography,
      68, 120, 10, 'riding', 61, true, now()
    ),
    -- Tuan Kiet: bat Blurred -> server tu dong lam tron toa do ~750m va an toc do!
    (
      u_tuan_kiet,
      extensions.ST_SetSRID(extensions.ST_MakePoint(106.6982, 10.7745), 4326)::extensions.geography,
      32, 40, 12, 'riding', 42, false, now()
    )
  on conflict (user_id) do update set
    location = excluded.location,
    speed_kmh = excluded.speed_kmh,
    heading = excluded.heading,
    activity_type = excluded.activity_type,
    battery_level = excluded.battery_level,
    is_charging = excluded.is_charging,
    updated_at = now();

  -- 4. Tu dong ket ban 2 chieu voi tat ca tai khoan that da tao trong public.users
  for real_user in
    select id from public.users
    where id not in (u_minh_anh, u_hai_dang, u_tuan_kiet)
  loop
    insert into public.friendships (user_id, friend_id, status, custom_privacy)
    values
      (real_user.id, u_minh_anh, 'accepted', 'default'),
      (u_minh_anh, real_user.id, 'accepted', 'default'),
      (real_user.id, u_hai_dang, 'accepted', 'default'),
      (u_hai_dang, real_user.id, 'accepted', 'default'),
      (real_user.id, u_tuan_kiet, 'accepted', 'default'),
      (u_tuan_kiet, real_user.id, 'accepted', 'default')
    on conflict (user_id, friend_id) do update set status = 'accepted';
  end loop;
end $$;

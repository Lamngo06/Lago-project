-- =============================================================================
-- LAGO M5 Migration: Push Notification Tokens & Widget Sync Status
-- Chay trong 1 tab "New query" TRONG HOAN TOAN tren Supabase SQL Editor
-- =============================================================================

create or replace function public.upsert_device_token(
  p_platform text,
  p_push_token text,
  p_widget_enabled boolean default true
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

  if p_platform not in ('ios', 'android') then
    raise exception 'Invalid platform';
  end if;

  insert into public.device_tokens (user_id, platform, push_token, widget_enabled, updated_at)
  values (me, p_platform, p_push_token, coalesce(p_widget_enabled, true), now())
  on conflict (user_id, push_token) do update set
    widget_enabled = excluded.widget_enabled,
    updated_at = now();
end;
$$;

grant execute on function public.upsert_device_token(text, text, boolean) to authenticated;

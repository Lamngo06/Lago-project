// =============================================================================
// Supabase Edge Function: push-geo-photo (Deno)
// Gui Push Notification (Expo Push API -> FCM/APNs) toi ban be khi co Geo-Photo moi
// Deploy: npx supabase functions deploy push-geo-photo
// =============================================================================
// @ts-nocheck — Deno Edge Runtime file (not compiled by mobile TypeScript)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

interface PushPayload {
  photo_id: string;
  sender_name: string;
  thumb_url: string;
  location_name?: string | null;
  speed_at_capture?: number | null;
}

Deno.serve(async (req) => {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), { status: 401 });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

    // Verify caller identity
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
    }

    const body = (await req.json()) as PushPayload;
    const admin = createClient(supabaseUrl, serviceRoleKey);

    // Find accepted friends of sender
    const { data: friends } = await admin
      .from('friendships')
      .select('friend_id')
      .eq('user_id', userData.user.id)
      .eq('status', 'accepted');

    const friendIds = (friends ?? []).map((f) => f.friend_id);
    if (friendIds.length === 0) {
      return new Response(JSON.stringify({ sent: 0 }), { status: 200 });
    }

    // Fetch Expo Push Tokens for those friends
    const { data: tokens } = await admin
      .from('device_tokens')
      .select('push_token')
      .in('user_id', friendIds);

    const expoTokens = (tokens ?? [])
      .map((t) => t.push_token as string)
      .filter((tok) => tok.startsWith('ExponentPushToken[') || tok.startsWith('ExpoPushToken['));

    if (expoTokens.length === 0) {
      return new Response(JSON.stringify({ sent: 0 }), { status: 200 });
    }

    const speedPart =
      body.speed_at_capture != null && body.speed_at_capture >= 3
        ? `${Math.round(body.speed_at_capture)} km/h`
        : 'Đang dừng';
    const subtitle = [speedPart, body.location_name].filter(Boolean).join(' · ');

    const messages = expoTokens.map((to) => ({
      to,
      sound: 'default',
      priority: 'high',
      title: `📸 ${body.sender_name} vừa gửi Geo-Photo`,
      body: subtitle || 'Mở Lago để xem vị trí trên bản đồ!',
      mutableContent: true,
      data: {
        type: 'geo_photo',
        photo_id: body.photo_id,
        thumb_url: body.thumb_url,
      },
    }));

    const pushRes = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(messages),
    });

    const pushJson = await pushRes.json();
    return new Response(JSON.stringify({ sent: messages.length, result: pushJson }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), { status: 500 });
  }
});

import { supabase } from '../lib/supabase';
import type {
  BreadcrumbPoint,
  CustomPrivacy,
  FilteredTelemetry,
  FriendItem,
  IncomingFriendRequest,
  PeerBreadcrumbRow,
  ServerPrivacyMode,
  UserProfile,
  VisiblePeerLocation,
} from '../types/lago';

function requireClient() {
  if (!supabase) {
    throw new Error('Supabase chưa được cấu hình. Hãy điền mobile/.env trước.');
  }
  return supabase;
}

export function formatError(err: unknown, fallback = 'Đã xảy ra lỗi.'): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'object' && err !== null) {
    const e = err as { message?: string; code?: string; details?: string; hint?: string };
    const parts = [e.code ? `[${e.code}]` : null, e.message, e.details, e.hint].filter(Boolean);
    if (parts.length > 0) return parts.join(' — ');
  }
  return fallback;
}

function normalizeUsername(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '');
}

export async function getMyProfile(userId: string): Promise<UserProfile | null> {
  const client = requireClient();
  const { data, error } = await client
    .from('users')
    .select('id, username, display_name, avatar_url, privacy_mode, frozen_at')
    .eq('id', userId)
    .maybeSingle();

  if (error) throw error;
  return data as UserProfile | null;
}

export async function createMyProfile(
  _userId: string,
  rawUsername: string,
  displayName: string
): Promise<UserProfile> {
  const client = requireClient();
  const username = normalizeUsername(rawUsername);
  if (username.length < 3) {
    throw new Error('Username cần ít nhất 3 ký tự không dấu (chữ thường, số hoặc _).');
  }

  const { data, error } = await client.rpc('create_my_profile', {
    p_username: username,
    p_display_name: displayName.trim() || username,
  });

  if (error) {
    if (error.code === '23505') {
      throw new Error(`Username @${username} đã có người dùng. Hãy chọn tên khác.`);
    }
    throw new Error(formatError(error, 'Không thể tạo hồ sơ trên Supabase.'));
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    throw new Error('Server không trả về dữ liệu hồ sơ sau khi tạo.');
  }
  return row as UserProfile;
}

export async function updateMyPrivacyMode(
  userId: string,
  mode: ServerPrivacyMode
): Promise<UserProfile> {
  const client = requireClient();
  const { data, error } = await client
    .from('users')
    .update({ privacy_mode: mode })
    .eq('id', userId)
    .select('id, username, display_name, avatar_url, privacy_mode, frozen_at')
    .single();

  if (error) throw error;
  return data as UserProfile;
}

export async function syncMyLocation(
  telemetry: FilteredTelemetry,
  batteryLevel: number | null,
  isCharging: boolean
): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('upsert_live_location', {
    p_lat: telemetry.lat,
    p_lng: telemetry.lng,
    p_speed_kmh: telemetry.speedKmh,
    p_heading: telemetry.heading,
    p_accuracy_m: telemetry.accuracyM,
    p_activity_type: telemetry.activityType,
    p_battery_level: batteryLevel,
    p_is_charging: isCharging,
  });
  if (error) throw error;
}

export async function fetchVisiblePeers(): Promise<VisiblePeerLocation[]> {
  const client = requireClient();
  const { data, error } = await client.rpc('get_visible_locations');
  if (error) throw error;
  return (data ?? []) as VisiblePeerLocation[];
}

export async function sendFriendRequestByUsername(
  myId: string,
  rawUsername: string
): Promise<string> {
  const client = requireClient();
  const username = rawUsername.trim().toLowerCase().replace(/^@/, '');
  if (!username) throw new Error('Hãy nhập username của bạn bè.');

  const { data: target, error: findErr } = await client
    .from('users')
    .select('id, username, display_name')
    .eq('username', username)
    .maybeSingle();

  if (findErr) throw findErr;
  if (!target) throw new Error(`Không tìm thấy người dùng @${username}.`);
  if (target.id === myId) throw new Error('Bạn không thể tự kết bạn với chính mình.');

  const { error: insertErr } = await client.from('friendships').upsert(
    {
      user_id: myId,
      friend_id: target.id,
      status: 'pending',
      custom_privacy: 'default',
    },
    { onConflict: 'user_id,friend_id' }
  );

  if (insertErr) throw insertErr;
  return target.display_name as string;
}

export async function listFriendsAndRequests(myId: string): Promise<{
  friends: FriendItem[];
  incoming: IncomingFriendRequest[];
}> {
  const client = requireClient();

  const [acceptedRes, incomingRes] = await Promise.all([
    client
      .from('friendships')
      .select('friend_id, custom_privacy')
      .eq('user_id', myId)
      .eq('status', 'accepted'),
    client
      .from('friendships')
      .select('user_id, created_at')
      .eq('friend_id', myId)
      .eq('status', 'pending'),
  ]);

  if (acceptedRes.error) throw acceptedRes.error;
  if (incomingRes.error) throw incomingRes.error;

  const friendIds = (acceptedRes.data ?? []).map((r) => r.friend_id as string);
  const requesterIds = (incomingRes.data ?? []).map((r) => r.user_id as string);
  const allUserIds = Array.from(new Set([...friendIds, ...requesterIds]));

  const profileMap = new Map<
    string,
    { username: string; display_name: string; avatar_url: string | null }
  >();

  if (allUserIds.length > 0) {
    const { data: usersData, error: usersErr } = await client
      .from('users')
      .select('id, username, display_name, avatar_url')
      .in('id', allUserIds);
    if (usersErr) throw usersErr;
    for (const u of usersData ?? []) {
      profileMap.set(u.id as string, {
        username: u.username as string,
        display_name: u.display_name as string,
        avatar_url: (u.avatar_url as string | null) ?? null,
      });
    }
  }

  const friends: FriendItem[] = (acceptedRes.data ?? []).map((row) => {
    const p = profileMap.get(row.friend_id as string);
    return {
      friend_id: row.friend_id as string,
      username: p?.username ?? 'unknown',
      display_name: p?.display_name ?? 'Bạn bè',
      avatar_url: p?.avatar_url ?? null,
      custom_privacy: (row.custom_privacy as CustomPrivacy) ?? 'default',
    };
  });

  const incoming: IncomingFriendRequest[] = (incomingRes.data ?? []).map((row) => {
    const p = profileMap.get(row.user_id as string);
    return {
      requester_id: row.user_id as string,
      username: p?.username ?? 'unknown',
      display_name: p?.display_name ?? 'Người dùng mới',
      created_at: row.created_at as string,
    };
  });

  return { friends, incoming };
}

export async function acceptFriendRequest(requesterId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('accept_friend_request', {
    p_requester_id: requesterId,
  });
  if (error) throw error;
}

export async function setFriendCustomPrivacy(
  myId: string,
  friendId: string,
  customPrivacy: CustomPrivacy
): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from('friendships')
    .update({ custom_privacy: customPrivacy, updated_at: new Date().toISOString() })
    .eq('user_id', myId)
    .eq('friend_id', friendId);
  if (error) throw error;
}

export async function removeFriendship(targetId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('remove_friendship', {
    p_target_id: targetId,
  });
  if (error) throw error;
}

export async function uploadBreadcrumbsBatch(points: BreadcrumbPoint[]): Promise<number> {
  if (points.length === 0) return 0;
  const client = requireClient();
  const { data, error } = await client.rpc('insert_breadcrumbs_batch', {
    p_points: points,
  });
  if (error) throw error;
  return (data as number) ?? 0;
}

export async function fetchRecentBreadcrumbs(hours = 2): Promise<PeerBreadcrumbRow[]> {
  const client = requireClient();
  const { data, error } = await client.rpc('get_recent_breadcrumbs', {
    p_hours: hours,
  });
  if (error) throw error;
  return (data ?? []) as PeerBreadcrumbRow[];
}

/**
 * Permanently deletes the current user's account and all associated data
 * (Google Play / CH Play Data Deletion Policy compliant).
 */
export async function deleteMyAccount(userId: string): Promise<void> {
  const client = requireClient();

  // 1. Best-effort cleanup of user's uploaded media files in Supabase Storage
  for (const bucket of ['geo-photos', 'voice-notes']) {
    try {
      const { data: files } = await client.storage.from(bucket).list(userId, { limit: 200 });
      if (files && files.length > 0) {
        const paths = files.map((f) => `${userId}/${f.name}`);
        await client.storage.from(bucket).remove(paths);
      }
    } catch {
      // Never block account deletion if bucket is empty or already cleaned
    }
  }

  // 2. Delete all database records + auth.users via server RPC
  const { error } = await client.rpc('delete_my_account');
  if (error) {
    throw new Error(
      formatError(
        error,
        'Không thể xóa tài khoản lúc này. Hãy đảm bảo đã chạy migration 0010_delete_account_rpc.sql.'
      )
    );
  }

  // 3. Clear local auth session
  await client.auth.signOut({ scope: 'local' }).catch(() => {});
}

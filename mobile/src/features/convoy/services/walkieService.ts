import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { supabase } from '../../../shared/lib/supabase';
import { formatError } from '../../../shared/services/lagoApi';

const VOICE_BUCKET = 'voice-notes';
let activePlayer: AudioPlayer | null = null;

export async function uploadWalkieVoiceClip(
  userId: string,
  localUri: string
): Promise<string> {
  if (!supabase) {
    throw new Error('Supabase chưa được cấu hình.');
  }

  const res = await fetch(localUri);
  const buffer = await res.arrayBuffer();
  const path = `${userId}/${Date.now()}.m4a`;

  const { error } = await supabase.storage.from(VOICE_BUCKET).upload(path, buffer, {
    contentType: 'audio/mp4',
    upsert: false,
  });

  if (error) {
    throw new Error(formatError(error, 'Không thể tải tin nhắn thoại Walkie-Talkie.'));
  }

  return supabase.storage.from(VOICE_BUCKET).getPublicUrl(path).data.publicUrl;
}

export async function playWalkieAudio(url: string): Promise<void> {
  try {
    await setAudioModeAsync({
      playsInSilentMode: true,
      allowsRecording: false,
    });
    if (activePlayer) {
      activePlayer.remove();
      activePlayer = null;
    }
    const player = createAudioPlayer(url);
    activePlayer = player;
    player.play();
  } catch {
    // Ignore playback errors cleanly
  }
}

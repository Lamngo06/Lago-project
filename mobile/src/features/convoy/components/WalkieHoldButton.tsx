import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { uploadWalkieVoiceClip } from '../services/walkieService';
import { colors, radius } from '../../../shared/theme/tokens';

interface Props {
  userId: string | null;
  label?: string;
  maxSeconds?: number;
  onSent: (audioUrl: string, durationSec: number) => void;
  onError?: (message: string) => void;
}

export function WalkieHoldButton({
  userId,
  label = '🎙️ Giữ nói (10s)',
  maxSeconds = 10,
  onSent,
  onError,
}: Props) {
  const recorder = useAudioRecorder(RecordingPresets.LOW_QUALITY);
  const [recording, setRecording] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [elapsed, setElapsed] = useState(0);

  const recordingRef = useRef(false);
  const startMsRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearTimer();
  }, []);

  const finishAndUpload = async () => {
    if (!recordingRef.current) return;
    recordingRef.current = false;
    setRecording(false);
    clearTimer();

    const durationSec = Math.max(0.5, (Date.now() - startMsRef.current) / 1000);

    try {
      await recorder.stop();
      const uri = recorder.uri;
      if (!uri || !userId || durationSec < 0.4) {
        return;
      }

      setUploading(true);
      const audioUrl = await uploadWalkieVoiceClip(userId, uri);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onSent(audioUrl, Math.round(durationSec * 10) / 10);
    } catch (e: unknown) {
      onError?.(e instanceof Error ? e.message : 'Không thể gửi tin nhắn thoại.');
    } finally {
      setUploading(false);
      setElapsed(0);
    }
  };

  const handlePressIn = async () => {
    if (uploading || recordingRef.current) return;
    if (!userId) {
      onError?.('Bạn cần đăng nhập để dùng Walkie-Talkie.');
      return;
    }

    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        onError?.('Hãy cấp quyền Micro để dùng bộ đàm nhanh.');
        return;
      }

      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });

      await recorder.prepareToRecordAsync();
      recorder.record();

      recordingRef.current = true;
      startMsRef.current = Date.now();
      setRecording(true);
      setElapsed(0);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});

      timerRef.current = setInterval(() => {
        const sec = (Date.now() - startMsRef.current) / 1000;
        setElapsed(sec);
        if (sec >= maxSeconds) {
          finishAndUpload();
        }
      }, 150);
    } catch (e: unknown) {
      recordingRef.current = false;
      setRecording(false);
      clearTimer();
      onError?.(e instanceof Error ? e.message : 'Không thể khởi động Micro.');
    }
  };

  return (
    <Pressable
      style={[styles.btn, recording && styles.btnRecording, uploading && styles.btnUploading]}
      onPressIn={handlePressIn}
      onPressOut={finishAndUpload}
      disabled={uploading}
    >
      {uploading ? (
        <ActivityIndicator size="small" color={colors.cyan} />
      ) : (
        <Text style={[styles.text, recording && styles.textRecording]} numberOfLines={1}>
          {recording ? `🔴 Đang thu ${elapsed.toFixed(1)}s / ${maxSeconds}s` : label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    flex: 1,
    minHeight: 42,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(34, 211, 238, 0.45)',
    backgroundColor: 'rgba(34, 211, 238, 0.14)',
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnRecording: {
    backgroundColor: 'rgba(255, 46, 84, 0.24)',
    borderColor: colors.red,
  },
  btnUploading: {
    opacity: 0.7,
  },
  text: {
    color: colors.cyan,
    fontSize: 12.5,
    fontWeight: '800',
  },
  textRecording: {
    color: '#FF7A92',
  },
});

import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../../../shared/lib/supabase';
import { createMyProfile, formatError } from '../../../shared/services/lagoApi';
import { useLagoStore } from '../../../shared/store/useLagoStore';
import { colors, radius } from '../../../shared/theme/tokens';

export function ProfileSetupScreen() {
  const session = useLagoStore((s) => s.session);
  const setProfile = useLagoStore((s) => s.setProfile);

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async () => {
    if (!session?.user?.id) return;
    setLoading(true);
    setError(null);
    try {
      const created = await createMyProfile(session.user.id, username, displayName);
      setProfile(created);
    } catch (e: unknown) {
      setError(formatError(e, 'Không thể tạo hồ sơ.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.inner}>
        <Text style={styles.title}>Thiết lập hồ sơ Lago</Text>
        <Text style={styles.subtitle}>
          Chọn @username để bạn bè tìm thấy bạn trong vòng tròn thân thiết.
        </Text>

        <View style={styles.card}>
          <Text style={styles.label}>Username (chữ thường, số, _)</Text>
          <TextInput
            style={styles.input}
            placeholder="vd: minh_anh"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            value={username}
            onChangeText={setUsername}
          />

          <Text style={styles.label}>Tên hiển thị trên bản đồ</Text>
          <TextInput
            style={styles.input}
            placeholder="vd: Minh Anh"
            placeholderTextColor={colors.textMuted}
            value={displayName}
            onChangeText={setDisplayName}
          />

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <Pressable
            style={[styles.primaryBtn, loading && { opacity: 0.65 }]}
            onPress={handleSave}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color={colors.bgApp} />
            ) : (
              <Text style={styles.primaryBtnText}>Bắt đầu vào bản đồ →</Text>
            )}
          </Pressable>

          <Pressable
            style={styles.logoutBtn}
            onPress={() => supabase?.auth.signOut()}
          >
            <Text style={styles.logoutText}>Đăng xuất / Đổi tài khoản</Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgApp,
  },
  inner: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 22,
    gap: 12,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 24,
    fontWeight: '800',
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: 13.5,
    lineHeight: 20,
    marginBottom: 8,
  },
  card: {
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: 18,
    gap: 10,
  },
  label: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  input: {
    backgroundColor: colors.bgSurface,
    borderColor: colors.borderStrong,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.textPrimary,
    fontSize: 14,
  },
  errorText: {
    color: colors.red,
    fontSize: 12.5,
    fontWeight: '600',
  },
  primaryBtn: {
    backgroundColor: colors.cyan,
    borderRadius: radius.md,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  primaryBtnText: {
    color: colors.bgApp,
    fontSize: 15,
    fontWeight: '800',
  },
  logoutBtn: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  logoutText: {
    color: colors.textSecondary,
    fontSize: 12.5,
    fontWeight: '600',
  },
});

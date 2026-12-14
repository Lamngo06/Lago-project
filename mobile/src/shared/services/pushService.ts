import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

// Show incoming Geo-Photo notifications cleanly while app is open
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/**
 * Registers the device for Expo Push Notifications and stores the token in Supabase.
 * Gracefully no-ops if Firebase google-services.json is not yet configured.
 */
export async function registerPushTokenIfAvailable(): Promise<string | null> {
  if (!isSupabaseConfigured || !supabase) return null;

  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('geo-photos', {
        name: 'Geo-Photo & Widget',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 180, 100, 180],
        lightColor: '#22D3EE',
      });
    }

    const { status: existing } = await Notifications.getPermissionsAsync();
    let finalStatus = existing;
    if (existing !== 'granted') {
      const req = await Notifications.requestPermissionsAsync();
      finalStatus = req.status;
    }
    if (finalStatus !== 'granted') return null;

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ??
      Constants.easConfig?.projectId;
    if (!projectId) return null;

    const tokenRes = await Notifications.getExpoPushTokenAsync({ projectId });
    const pushToken = tokenRes.data;
    if (!pushToken) return null;

    await supabase.rpc('upsert_device_token', {
      p_platform: Platform.OS === 'ios' ? 'ios' : 'android',
      p_push_token: pushToken,
      p_widget_enabled: true,
    });

    return pushToken;
  } catch {
    // Expected when google-services.json (FCM) hasn't been added yet — widget still works locally!
    return null;
  }
}

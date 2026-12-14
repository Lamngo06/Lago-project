import { useEffect, useRef } from 'react';
import { Alert } from 'react-native';
import * as Battery from 'expo-battery';
import * as Location from 'expo-location';
import {
  isBackgroundDisabledByUser,
  isBackgroundTrackingRunning,
  setBackgroundDisabledByUser,
  startBackgroundTracking,
} from '../services/backgroundLocationTask';
import { TelemetryFilter } from '../services/telemetryFilter';
import { useLagoStore } from '../../../shared/store/useLagoStore';

/**
 * Streams real Android/iOS foreground GPS + battery level into LagoStore,
 * passing raw GPS speed through TelemetryFilter to prevent jumps at traffic lights.
 */
export function useLiveDeviceTelemetry(): void {
  const privacyMode = useLagoStore((s) => s.privacyMode);
  const setTelemetry = useLagoStore((s) => s.setTelemetry);
  const setDeviceHeading = useLagoStore((s) => s.setDeviceHeading);
  const setBattery = useLagoStore((s) => s.setBattery);
  const setLocationPermission = useLagoStore((s) => s.setLocationPermission);
  const setBgTrackingEnabled = useLagoStore((s) => s.setBgTrackingEnabled);
  const bgPromptedRef = useRef(false);

  const filterRef = useRef(new TelemetryFilter());
  const privacyRef = useRef(privacyMode);
  privacyRef.current = privacyMode;

  // Battery subscription
  useEffect(() => {
    let mounted = true;
    let levelSub: Battery.Subscription | null = null;
    let stateSub: Battery.Subscription | null = null;

    async function initBattery() {
      try {
        const [level, state] = await Promise.all([
          Battery.getBatteryLevelAsync(),
          Battery.getBatteryStateAsync(),
        ]);
        if (!mounted) return;
        const pct = level >= 0 ? Math.round(level * 100) : null;
        const charging =
          state === Battery.BatteryState.CHARGING ||
          state === Battery.BatteryState.FULL;
        setBattery(pct, charging);

        levelSub = Battery.addBatteryLevelListener(({ batteryLevel }) => {
          const currentCharging = useLagoStore.getState().isCharging;
          setBattery(batteryLevel >= 0 ? Math.round(batteryLevel * 100) : null, currentCharging);
        });
        stateSub = Battery.addBatteryStateListener(({ batteryState }) => {
          const currentLevel = useLagoStore.getState().batteryLevel;
          setBattery(
            currentLevel,
            batteryState === Battery.BatteryState.CHARGING ||
              batteryState === Battery.BatteryState.FULL
          );
        });
      } catch {
        // Battery API may be unavailable on web/emulators
      }
    }

    initBattery();
    return () => {
      mounted = false;
      levelSub?.remove();
      stateSub?.remove();
    };
  }, [setBattery]);

  // Foreground GPS subscription (M3 will upgrade this to Background TaskManager)
  useEffect(() => {
    let subscription: Location.LocationSubscription | null = null;
    let cancelled = false;

    async function startWatching() {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (cancelled) return;

        if (status !== 'granted') {
          setLocationPermission('denied');
          return;
        }
        setLocationPermission('granted');

        // Auto-enable background GPS by default unless the user explicitly turned it OFF
        const userDisabledBg = await isBackgroundDisabledByUser();
        if (!cancelled && !userDisabledBg) {
          const alreadyRunning = await isBackgroundTrackingRunning();
          if (alreadyRunning) {
            setBgTrackingEnabled(true);
          } else {
            const bgPerm = await Location.getBackgroundPermissionsAsync();
            if (bgPerm.status === 'granted') {
              const started = await startBackgroundTracking();
              if (!cancelled) setBgTrackingEnabled(started.ok);
            } else if (!bgPromptedRef.current && !cancelled) {
              bgPromptedRef.current = true;
              // Prominent disclosure before Android's "Allow all the time" screen (CH Play compliant)
              Alert.alert(
                'Bật vị trí chạy ngầm mặc định',
                'Lago cần quyền vị trí "Luôn cho phép" để tiếp tục cập nhật vị trí & tốc độ cho bạn bè/đồng đội khi tắt màn hình. Bạn có thể chủ động tắt bất kỳ lúc nào trong mục Xem thêm.',
                [
                  {
                    text: 'Tắt chạy ngầm',
                    style: 'cancel',
                    onPress: () => {
                      setBackgroundDisabledByUser(true);
                      setBgTrackingEnabled(false);
                    },
                  },
                  {
                    text: 'Cho phép chạy ngầm',
                    onPress: async () => {
                      const started = await startBackgroundTracking();
                      if (!cancelled) setBgTrackingEnabled(started.ok);
                    },
                  },
                ]
              );
            }
          }
        }

        subscription = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.High,
            timeInterval: 2000,
            distanceInterval: 3,
          },
          (loc) => {
            const filtered = filterRef.current.process(
              {
                lat: loc.coords.latitude,
                lng: loc.coords.longitude,
                rawSpeedMs: loc.coords.speed,
                heading: loc.coords.heading,
                accuracyM: loc.coords.accuracy,
                timestampMs: loc.timestamp,
              },
              privacyRef.current === 'sleeping'
            );
            setTelemetry(filtered);
          }
        );
      } catch {
        if (!cancelled) setLocationPermission('denied');
      }
    }

    startWatching();
    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, [setBgTrackingEnabled, setLocationPermission, setTelemetry]);

  // Real phone magnetometer / compass heading with circular EMA smoothing + deadzone (anti-jitter!)
  useEffect(() => {
    let headingSub: Location.LocationSubscription | null = null;
    let cancelled = false;
    let lastEmitMs = 0;
    let smoothDeg: number | null = null;
    let lastEmittedDeg: number | null = null;

    async function startHeading() {
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (!perm.granted || cancelled) return;

        headingSub = await Location.watchHeadingAsync((data) => {
          const raw = data.trueHeading >= 0 ? data.trueHeading : data.magHeading;
          if (!Number.isFinite(raw) || raw < 0) return;

          // Circular Exponential Moving Average (alpha = 0.22 absorbs magnetic spikes smoothly)
          if (smoothDeg == null) {
            smoothDeg = raw;
          } else {
            const shortestDelta = ((raw - smoothDeg + 540) % 360) - 180;
            // Ignore tiny < 2 deg sensor noise before integrating
            if (Math.abs(shortestDelta) < 2) return;
            smoothDeg = (smoothDeg + shortestDelta * 0.22 + 360) % 360;
          }

          const now = Date.now();
          if (now - lastEmitMs < 320) return;

          // Hysteresis deadzone: only push to UI/map when smoothed angle shifts >= 7 degrees
          if (lastEmittedDeg != null) {
            const diffFromLast = Math.abs(((smoothDeg - lastEmittedDeg + 540) % 360) - 180);
            if (diffFromLast < 7) return;
          }

          lastEmitMs = now;
          lastEmittedDeg = Math.round(smoothDeg);
          setDeviceHeading(lastEmittedDeg);
        });
      } catch {
        // Magnetometer unavailable on some emulators
      }
    }

    startHeading();
    return () => {
      cancelled = true;
      headingSub?.remove();
    };
  }, [setDeviceHeading]);
}

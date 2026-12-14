import { useEffect, useRef } from 'react';
import * as Battery from 'expo-battery';
import * as Location from 'expo-location';
import { TelemetryFilter } from '../services/telemetryFilter';
import { useLagoStore } from '../../../shared/store/useLagoStore';

/**
 * Streams real Android/iOS foreground GPS + battery level into LagoStore,
 * passing raw GPS speed through TelemetryFilter to prevent jumps at traffic lights.
 */
export function useLiveDeviceTelemetry(): void {
  const privacyMode = useLagoStore((s) => s.privacyMode);
  const setTelemetry = useLagoStore((s) => s.setTelemetry);
  const setBattery = useLagoStore((s) => s.setBattery);
  const setLocationPermission = useLagoStore((s) => s.setLocationPermission);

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
  }, [setLocationPermission, setTelemetry]);
}

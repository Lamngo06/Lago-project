import { speedThresholds } from '../../../shared/theme/tokens';
import type { ActivityType, FilteredTelemetry, TelemetrySample } from '../../../shared/types/lago';

export interface SpeedFilterConfig {
  /** Ignore samples with worse horizontal accuracy than this (meters) */
  maxAccuracyM: number;
  /** Maximum physically plausible acceleration spike per second (km/h per s) */
  maxDeltaKmhPerSec: number;
  /** EMA smoothing factor (0..1). Lower = smoother, higher = more responsive */
  emaAlpha: number;
}

const DEFAULT_CONFIG: SpeedFilterConfig = {
  maxAccuracyM: 35,
  maxDeltaKmhPerSec: 45,
  emaAlpha: 0.35,
};

/**
 * Filters raw mobile GPS readings to eliminate urban-canyon speed spikes
 * and jitter while stopped at traffic lights.
 */
export class TelemetryFilter {
  private readonly config: SpeedFilterConfig;
  private lastSample: FilteredTelemetry | null = null;

  constructor(config: Partial<SpeedFilterConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  public reset(): void {
    this.lastSample = null;
  }

  public process(sample: TelemetrySample, isSleeping = false): FilteredTelemetry {
    if (isSleeping) {
      const sleepingState: FilteredTelemetry = {
        lat: sample.lat,
        lng: sample.lng,
        speedKmh: 0,
        heading: null,
        activityType: 'sleeping',
        isHighSpeed: false,
        accuracyM: sample.accuracyM,
        updatedAt: sample.timestampMs,
      };
      this.lastSample = sleepingState;
      return sleepingState;
    }

    const rawKmh =
      sample.rawSpeedMs != null && sample.rawSpeedMs >= 0
        ? sample.rawSpeedMs * 3.6
        : 0;

    const prevSpeed = this.lastSample?.speedKmh ?? 0;
    const dtSec = this.lastSample
      ? Math.max(0.5, (sample.timestampMs - this.lastSample.updatedAt) / 1000)
      : 1;

    // Step 1: Accuracy gate — hold previous speed if GPS accuracy is too poor
    const hasPoorAccuracy =
      sample.accuracyM != null && sample.accuracyM > this.config.maxAccuracyM;

    let candidateSpeed = hasPoorAccuracy ? prevSpeed : rawKmh;

    // Step 2: Physical sanity clamp — reject impossible acceleration spikes
    const maxAllowedJump = this.config.maxDeltaKmhPerSec * dtSec;
    if (this.lastSample && candidateSpeed - prevSpeed > maxAllowedJump) {
      candidateSpeed = prevSpeed;
    }

    // Step 3: Exponential Moving Average smoothing
    const smoothed = this.lastSample
      ? this.config.emaAlpha * candidateSpeed + (1 - this.config.emaAlpha) * prevSpeed
      : candidateSpeed;

    // Dead-zone below 3 km/h to prevent drift while stopped
    const finalSpeed = smoothed < speedThresholds.stillMaxKmh ? 0 : Math.round(smoothed);

    const activityType = classifyActivity(finalSpeed);
    const filtered: FilteredTelemetry = {
      lat: sample.lat,
      lng: sample.lng,
      speedKmh: finalSpeed,
      heading: finalSpeed >= speedThresholds.stillMaxKmh ? sample.heading : null,
      activityType,
      isHighSpeed: finalSpeed > speedThresholds.highSpeedAlertKmh,
      accuracyM: sample.accuracyM,
      updatedAt: sample.timestampMs,
    };

    this.lastSample = filtered;
    return filtered;
  }
}

export function classifyActivity(speedKmh: number): ActivityType {
  if (speedKmh < speedThresholds.stillMaxKmh) return 'still';
  if (speedKmh < speedThresholds.ridingMinKmh) return 'walking';
  return 'riding';
}

/** Haversine distance in kilometers between two lat/lng coordinates */
export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Anti-drift smart trail gate: prevents messy GPS spiderweb scribbles when standing
 * still or walking indoors, while recording clean road paths while riding.
 */
export function shouldRecordTrailPoint(
  lastPoint: { lat: number; lng: number } | null,
  next: { lat: number; lng: number; speedKmh: number; accuracyM: number | null }
): boolean {
  // Reject noisy indoor / weak-satellite readings
  if (next.accuracyM != null && next.accuracyM > 25) return false;

  if (!lastPoint) {
    // Only seed trail start if actually moving >= 5 km/h or crisp outdoor lock (<= 15m)
    return next.speedKmh >= 5 || (next.accuracyM != null && next.accuracyM <= 15);
  }

  const movedKm = haversineKm(lastPoint.lat, lastPoint.lng, next.lat, next.lng);

  // Reject impossible single-step GPS teleport glitches (> 1.5 km)
  if (movedKm > 1.5) return false;

  // When riding/moving (>= 5 km/h): record clean point every >= 25m
  if (next.speedKmh >= 5) {
    return movedKm >= 0.025;
  }

  // When walking slowly or stopped (< 5 km/h): ignore small indoor drift;
  // only record if displaced >= 45m with strong outdoor GPS accuracy (<= 18m)
  return movedKm >= 0.045 && (next.accuracyM == null || next.accuracyM <= 18);
}

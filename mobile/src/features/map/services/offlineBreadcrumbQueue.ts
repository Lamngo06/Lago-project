import AsyncStorage from '@react-native-async-storage/async-storage';
import type { BreadcrumbPoint } from '../../../shared/types/lago';
import { uploadBreadcrumbsBatch } from '../../../shared/services/lagoApi';
import { shouldRecordTrailPoint } from './telemetryFilter';

const QUEUE_KEY = 'lago_offline_breadcrumbs_v1';
const MAX_BUFFERED_POINTS = 500;

let isFlushing = false;

async function readQueue(): Promise<BreadcrumbPoint[]> {
  try {
    const raw = await AsyncStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BreadcrumbPoint[]) : [];
  } catch {
    return [];
  }
}

async function writeQueue(items: BreadcrumbPoint[]): Promise<void> {
  const trimmed =
    items.length > MAX_BUFFERED_POINTS
      ? items.slice(items.length - MAX_BUFFERED_POINTS)
      : items;
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(trimmed));
}

/**
 * Adds a breadcrumb point to the persistent offline queue if moved >= 30m
 * from the last buffered point. Returns the new queue length.
 */
export async function enqueueBreadcrumb(
  point: BreadcrumbPoint,
  accuracyM: number | null = null
): Promise<number> {
  const queue = await readQueue();
  const last = queue[queue.length - 1] ?? null;
  if (
    !shouldRecordTrailPoint(last ? { lat: last.lat, lng: last.lng } : null, {
      lat: point.lat,
      lng: point.lng,
      speedKmh: point.speed_kmh,
      accuracyM,
    })
  ) {
    return queue.length;
  }
  queue.push(point);
  await writeQueue(queue);
  return queue.length;
}

/**
 * Flushes all buffered breadcrumbs to Supabase in a single batch RPC call.
 * Keeps items safely queued if device is offline (e.g. tunnel/mountain pass).
 */
export async function flushBreadcrumbQueue(): Promise<{ flushed: number; remaining: number }> {
  if (isFlushing) {
    const current = await readQueue();
    return { flushed: 0, remaining: current.length };
  }

  isFlushing = true;
  try {
    const queue = await readQueue();
    if (queue.length === 0) {
      return { flushed: 0, remaining: 0 };
    }

    await uploadBreadcrumbsBatch(queue);
    await writeQueue([]);
    return { flushed: queue.length, remaining: 0 };
  } catch {
    const current = await readQueue();
    return { flushed: 0, remaining: current.length };
  } finally {
    isFlushing = false;
  }
}

export async function getBufferedBreadcrumbCount(): Promise<number> {
  const queue = await readQueue();
  return queue.length;
}

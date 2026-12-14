import { haversineKm } from '../../map/services/telemetryFilter';

/**
 * Formats minutes into concise Vietnamese duration:
 * e.g. 42 -> "42p", 202 -> "3h22p", 1232 -> "20h32p", 1500 -> "1n 1h".
 */
export function formatDurationMinutes(totalMinutes: number): string {
  const mins = Math.max(1, Math.round(totalMinutes));
  if (mins < 60) return `${mins}p`;
  if (mins >= 1440) {
    const days = Math.floor(mins / 1440);
    const remH = Math.floor((mins % 1440) / 60);
    return remH > 0 ? `${days}n ${remH}h` : `${days} ngày`;
  }
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${h}h${rem < 10 ? `0${rem}` : rem}p` : `${h}h`;
}

export type RouteVehicleMode = 'motorcycle' | 'car';

export interface PlaceSearchResult {
  id: string;
  name: string;
  subtitle: string;
  lat: number;
  lng: number;
}

export interface RouteOption {
  id: string;
  label: string;
  /** Road-matched [lng, lat][] polyline */
  coordinates: [number, number][];
  distanceKm: number;
  durationMin: number;
  hasToll: boolean;
  hasHighway: boolean;
}

export interface ActiveNavigationRoute {
  vehicleMode: RouteVehicleMode;
  destinationName: string;
  destinationLat: number;
  destinationLng: number;
  options: RouteOption[];
  selectedIndex: number;
  /** Convenience fields mirroring options[selectedIndex] */
  coordinates: [number, number][];
  distanceKm: number;
  durationMin: number;
  isRoadMatched: boolean;
}

/**
 * Decodes Valhalla's Google-encoded polyline6 (precision 1e6) into [lng, lat][] pairs.
 */
export function decodePolyline6(encoded: string): [number, number][] {
  const coords: [number, number][] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let b: number;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    const dLat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += dLat;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    const dLng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lng += dLng;

    coords.push([lng / 1e6, lat / 1e6]);
  }
  return coords;
}

interface ValhallaTrip {
  summary: {
    length: number;
    time: number;
    has_toll?: boolean;
    has_highway?: boolean;
  };
  legs: Array<{ shape: string }>;
}

function parseValhallaTrip(trip: ValhallaTrip, idx: number): RouteOption | null {
  const allCoords: [number, number][] = [];
  for (const leg of trip.legs ?? []) {
    if (leg.shape) {
      const seg = decodePolyline6(leg.shape);
      allCoords.push(...seg);
    }
  }
  if (allCoords.length < 2) return null;
  return {
    id: `valhalla_${idx}`,
    label: `Tuyến ${idx + 1}`,
    coordinates: allCoords,
    distanceKm: Math.round(trip.summary.length * 10) / 10,
    durationMin: Math.max(1, Math.round(trip.summary.time / 60)),
    hasToll: Boolean(trip.summary.has_toll),
    hasHighway: Boolean(trip.summary.has_highway),
  };
}

/**
 * Fetches real road routes for Vietnam supporting both Motorbike (avoids expressways/tolls)
 * and Car (allows expressways), plus alternative route choices.
 * Primary: free FOSSGIS Valhalla ($0, native motorcycle & auto profiles).
 * Fallback: free OSRM public router ($0).
 */
export async function fetchDrivingRoute(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number; name: string },
  vehicleMode: RouteVehicleMode = 'motorcycle'
): Promise<ActiveNavigationRoute> {
  // 1. Primary: Valhalla (supports native Vietnam-friendly motorcycle vs car + alternates)
  try {
    const body =
      vehicleMode === 'motorcycle'
        ? {
            locations: [
              { lat: from.lat, lon: from.lng },
              { lat: to.lat, lon: to.lng },
            ],
            costing: 'motorcycle',
            costing_options: {
              motorcycle: {
                use_highways: 0.0,
                use_tolls: 0.0,
              },
            },
            alternates: 2,
            units: 'kilometers',
          }
        : {
            locations: [
              { lat: from.lat, lon: from.lng },
              { lat: to.lat, lon: to.lng },
            ],
            costing: 'auto',
            alternates: 2,
            units: 'kilometers',
          };

    const res = await fetch('https://valhalla1.openstreetmap.de/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (res.ok) {
      const json = (await res.json()) as {
        trip?: ValhallaTrip;
        alternates?: Array<{ trip?: ValhallaTrip }>;
      };
      const options: RouteOption[] = [];
      if (json.trip) {
        const primary = parseValhallaTrip(json.trip, 0);
        if (primary) options.push(primary);
      }
      for (const alt of json.alternates ?? []) {
        if (alt.trip) {
          const parsed = parseValhallaTrip(alt.trip, options.length);
          if (parsed) options.push(parsed);
        }
      }
      if (options.length > 0) {
        const first = options[0];
        return {
          vehicleMode,
          destinationName: to.name,
          destinationLat: to.lat,
          destinationLng: to.lng,
          options,
          selectedIndex: 0,
          coordinates: first.coordinates,
          distanceKm: first.distanceKm,
          durationMin: first.durationMin,
          isRoadMatched: true,
        };
      }
    }
  } catch {
    // Fall through to OSRM backup
  }

  // 2. Fallback: Free public OSRM with alternatives
  try {
    const url =
      `https://router.project-osrm.org/route/v1/driving/` +
      `${from.lng},${from.lat};${to.lng},${to.lat}` +
      `?overview=full&geometries=geojson&alternatives=true`;

    const res = await fetch(url);
    if (!res.ok) throw new Error('OSRM HTTP error');
    const json = (await res.json()) as {
      routes?: Array<{
        distance: number;
        duration: number;
        geometry: { coordinates: [number, number][] };
      }>;
    };

    const options: RouteOption[] = (json.routes ?? [])
      .filter((r) => r.geometry?.coordinates?.length >= 2)
      .slice(0, 3)
      .map((r, i) => ({
        id: `osrm_${i}`,
        label: `Tuyến ${i + 1}`,
        coordinates: r.geometry.coordinates,
        distanceKm: Math.round((r.distance / 1000) * 10) / 10,
        durationMin: Math.max(
          1,
          Math.round((r.duration / 60) * (vehicleMode === 'motorcycle' ? 1.15 : 1))
        ),
        hasToll: false,
        hasHighway: vehicleMode === 'car',
      }));

    if (options.length > 0) {
      const first = options[0];
      return {
        vehicleMode,
        destinationName: to.name,
        destinationLat: to.lat,
        destinationLng: to.lng,
        options,
        selectedIndex: 0,
        coordinates: first.coordinates,
        distanceKm: first.distanceKm,
        durationMin: first.durationMin,
        isRoadMatched: true,
      };
    }
  } catch {
    // Fall through to offline straight line
  }

  const fallbackDist = haversineKm(from.lat, from.lng, to.lat, to.lng);
  const fallbackSpeed = vehicleMode === 'car' ? 42 : 34;
  const fallbackMin = Math.max(1, Math.round((fallbackDist / fallbackSpeed) * 60));
  const fallbackOpt: RouteOption = {
    id: 'offline_0',
    label: 'Tuyến 1',
    coordinates: [
      [from.lng, from.lat],
      [to.lng, to.lat],
    ],
    distanceKm: Math.round(fallbackDist * 10) / 10,
    durationMin: fallbackMin,
    hasToll: false,
    hasHighway: false,
  };

  return {
    vehicleMode,
    destinationName: to.name,
    destinationLat: to.lat,
    destinationLng: to.lng,
    options: [fallbackOpt],
    selectedIndex: 0,
    coordinates: fallbackOpt.coordinates,
    distanceKm: fallbackOpt.distanceKm,
    durationMin: fallbackOpt.durationMin,
    isRoadMatched: false,
  };
}

/**
 * Selects a different alternative route option from an already-fetched ActiveNavigationRoute.
 */
export function selectRouteOption(
  route: ActiveNavigationRoute,
  index: number
): ActiveNavigationRoute {
  const chosen = route.options[index];
  if (!chosen) return route;
  return {
    ...route,
    selectedIndex: index,
    coordinates: chosen.coordinates,
    distanceKm: chosen.distanceKm,
    durationMin: chosen.durationMin,
  };
}

/**
 * Snaps a raw recorded GPS track ([lng, lat][]) onto real roads for clean Trip Recap cards
 * (eliminates crow-flies shortcuts when saving a Recap). Uses free OSRM map-matching.
 */
export async function snapTrackToRoad(
  rawCoords: [number, number][]
): Promise<[number, number][]> {
  if (rawCoords.length < 2) return rawCoords;

  // Downsample to at most 45 evenly spaced points for fast, reliable OSRM matching
  const maxPts = 45;
  let sampled = rawCoords;
  if (rawCoords.length > maxPts) {
    sampled = [];
    for (let i = 0; i < maxPts; i++) {
      const idx = Math.round((i * (rawCoords.length - 1)) / (maxPts - 1));
      sampled.push(rawCoords[idx]);
    }
  }

  try {
    const coordStr = sampled.map(([lng, lat]) => `${lng.toFixed(6)},${lat.toFixed(6)}`).join(';');
    const radiusStr = sampled.map(() => '35').join(';');
    const url =
      `https://router.project-osrm.org/match/v1/driving/${coordStr}` +
      `?overview=full&geometries=geojson&radiuses=${radiusStr}&gaps=ignore`;

    const res = await fetch(url);
    if (!res.ok) return rawCoords;
    const json = (await res.json()) as {
      matchings?: Array<{ geometry?: { coordinates?: [number, number][] } }>;
    };

    const matched: [number, number][] = [];
    for (const m of json.matchings ?? []) {
      if (m.geometry?.coordinates?.length) {
        matched.push(...m.geometry.coordinates);
      }
    }
    return matched.length >= 2 ? matched : rawCoords;
  } catch {
    return rawCoords;
  }
}

/**
 * Free OpenStreetMap Nominatim place search scoped to Vietnam ($0, no API key).
 */
export async function searchVietnamPlaces(query: string): Promise<PlaceSearchResult[]> {
  const clean = query.trim();
  if (clean.length < 2) return [];

  const url =
    `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=vn&accept-language=vi&limit=6&q=` +
    encodeURIComponent(clean);

  const res = await fetch(url, {
    headers: {
      'User-Agent': 'LagoLiveMap/0.1 (Vietnam Touring App)',
    },
  });
  if (!res.ok) return [];

  const rows = (await res.json()) as Array<{
    place_id: number;
    name?: string;
    display_name: string;
    lat: string;
    lon: string;
  }>;

  return rows.map((r) => {
    const parts = r.display_name.split(',').map((s) => s.trim());
    return {
      id: String(r.place_id),
      name: r.name || parts[0] || clean,
      subtitle: parts.slice(1, 4).join(', '),
      lat: Number(r.lat),
      lng: Number(r.lon),
    };
  });
}

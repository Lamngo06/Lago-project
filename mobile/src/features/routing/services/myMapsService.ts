import AsyncStorage from '@react-native-async-storage/async-storage';
import type { CustomMyMapData, MyMapLine, MyMapPin } from '../../../shared/types/lago';

const SOLO_MYMAP_KEY = '@lago:solo_mymap_v1';
const MAX_POINTS_PER_LINE = 400;
const MAX_LINES = 25;
const MAX_PINS = 80;

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTagValue(block: string, tagName: string): string | null {
  const re = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = block.match(re);
  return m ? decodeXmlEntities(m[1]) : null;
}

function parseKmlCoordinates(coordText: string): [number, number][] {
  const tokens = coordText.trim().split(/\s+/);
  const coords: [number, number][] = [];
  for (const tok of tokens) {
    const parts = tok.split(',');
    if (parts.length < 2) continue;
    const lng = Number(parts[0]);
    const lat = Number(parts[1]);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180
    ) {
      coords.push([Math.round(lng * 1e6) / 1e6, Math.round(lat * 1e6) / 1e6]);
    }
  }
  return coords;
}

function downsampleLine(coords: [number, number][], maxPts: number): [number, number][] {
  if (coords.length <= maxPts) return coords;
  const out: [number, number][] = [];
  for (let i = 0; i < maxPts; i++) {
    const idx = Math.round((i * (coords.length - 1)) / (maxPts - 1));
    out.push(coords[idx]);
  }
  return out;
}

/**
 * Extracts Google My Maps `mid` from any Google My Maps URL or direct mid string.
 */
export function extractGoogleMyMapsMid(input: string): string | null {
  const trimmed = input.trim();
  const midMatch = trimmed.match(/[?&]mid=([A-Za-z0-9_-]{10,})/i);
  if (midMatch) return midMatch[1];

  // Allow pasting raw My Maps mid directly (typically starts with 1 and is 25-45 chars)
  if (/^[A-Za-z0-9_-]{20,60}$/.test(trimmed) && !trimmed.includes('http')) {
    return trimmed;
  }
  return null;
}

/**
 * Parses a KML XML string (e.g., from Google My Maps) into Lago's compact CustomMyMapData.
 */
export function parseKmlToMyMap(kmlXml: string, sourceUrl: string): CustomMyMapData {
  const trimmed = kmlXml.trim();
  if (!/<kml\b/i.test(trimmed) && !/<Placemark\b/i.test(trimmed)) {
    throw new Error(
      'Bản đồ My Maps này đang để Riêng tư hoặc link chưa đúng. Hãy bật Chia sẻ → "Bất kỳ ai có đường liên kết" trong Google My Maps rồi thử lại!'
    );
  }

  // Extract document title (before first Placemark/Folder)
  const docHeader = trimmed.split(/<Folder\b|<Placemark\b/i)[0] ?? trimmed;
  const title = extractTagValue(docHeader, 'name') || 'Cung đường Google My Maps';

  const lines: MyMapLine[] = [];
  const pins: MyMapPin[] = [];

  const placemarkRegex = /<Placemark\b[^>]*>([\s\S]*?)<\/Placemark>/gi;
  let match: RegExpExecArray | null;
  let pinIdx = 0;
  let lineIdx = 0;

  while ((match = placemarkRegex.exec(trimmed)) !== null) {
    const pm = match[1];
    const name = extractTagValue(pm, 'name') || '';
    const desc = extractTagValue(pm, 'description') || '';

    // 1. Extract all LineStrings in this Placemark
    const lineRegex = /<LineString\b[^>]*>[\s\S]*?<coordinates\b[^>]*>([\s\S]*?)<\/coordinates>[\s\S]*?<\/LineString>/gi;
    let lm: RegExpExecArray | null;
    while ((lm = lineRegex.exec(pm)) !== null) {
      if (lines.length >= MAX_LINES) break;
      const coords = parseKmlCoordinates(lm[1]);
      if (coords.length >= 2) {
        lineIdx += 1;
        lines.push({
          id: `line_${lineIdx}`,
          name: name || `Chặng ${lineIdx}`,
          coordinates: downsampleLine(coords, MAX_POINTS_PER_LINE),
        });
      }
    }

    // 2. Extract Point pins in this Placemark
    const pointRegex = /<Point\b[^>]*>[\s\S]*?<coordinates\b[^>]*>([\s\S]*?)<\/coordinates>[\s\S]*?<\/Point>/gi;
    let ptMatch: RegExpExecArray | null;
    while ((ptMatch = pointRegex.exec(pm)) !== null) {
      if (pins.length >= MAX_PINS) break;
      const coords = parseKmlCoordinates(ptMatch[1]);
      if (coords.length >= 1) {
        pinIdx += 1;
        pins.push({
          id: `pin_${pinIdx}`,
          name: name || `Điểm dừng ${pinIdx}`,
          description: desc ? desc.slice(0, 140) : null,
          lng: coords[0][0],
          lat: coords[0][1],
        });
      }
    }
  }

  if (lines.length === 0 && pins.length === 0) {
    throw new Error(
      'Bản đồ My Maps này chưa có tuyến đường hay điểm ghim nào. Hãy vẽ đường hoặc ghim điểm trên Google My Maps trước nhé.'
    );
  }

  // Compute map center for quick camera flyTo
  const firstCoord =
    lines[0]?.coordinates[0] ?? (pins[0] ? [pins[0].lng, pins[0].lat] : null);

  return {
    title: title.slice(0, 80),
    source_url: sourceUrl.trim().slice(0, 300),
    lines,
    pins,
    center: firstCoord ? { lng: firstCoord[0], lat: firstCoord[1] } : null,
    synced_at: new Date().toISOString(),
  };
}

/**
 * Fetches and parses a Google My Maps sharing link (or direct KML URL) into Lago.
 * Works 100% free ($0, no Google API key required) for maps shared as "Anyone with the link".
 */
export async function fetchGoogleMyMap(rawLink: string): Promise<CustomMyMapData> {
  const input = rawLink.trim();
  if (!input) {
    throw new Error('Hãy dán link chia sẻ Google My Maps vào ô trên.');
  }

  let mid = extractGoogleMyMapsMid(input);
  let kmlUrl: string | null = null;

  // Handle shortened goo.gl / maps.app.goo.gl links by following redirect
  if (!mid && /^https?:\/\/(goo\.gl|maps\.app\.goo\.gl|g\.co)\//i.test(input)) {
    const probe = await fetch(input, { redirect: 'follow' });
    mid = extractGoogleMyMapsMid(probe.url || '');
  }

  if (mid) {
    kmlUrl = `https://www.google.com/maps/d/kml?mid=${encodeURIComponent(mid)}&forcekml=1`;
  } else if (/^https?:\/\/.+\.kml(\?.*)?$/i.test(input)) {
    kmlUrl = input;
  } else {
    throw new Error(
      'Link chưa đúng định dạng Google My Maps (cần dạng https://www.google.com/maps/d/edit?mid=... hoặc file .kml).'
    );
  }

  const res = await fetch(kmlUrl, {
    headers: {
      Accept: 'application/vnd.google-earth.kml+xml, application/xml, text/xml, */*',
    },
  });

  if (!res.ok) {
    throw new Error(
      `Không tải được bản đồ từ Google My Maps (HTTP ${res.status}). Kiểm tra đã bật chia sẻ công khai chưa.`
    );
  }

  const xml = await res.text();
  return parseKmlToMyMap(xml, input);
}

export async function loadSavedSoloMyMap(): Promise<CustomMyMapData | null> {
  try {
    const raw = await AsyncStorage.getItem(SOLO_MYMAP_KEY);
    return raw ? (JSON.parse(raw) as CustomMyMapData) : null;
  } catch {
    return null;
  }
}

export async function saveSoloMyMap(map: CustomMyMapData | null): Promise<void> {
  try {
    if (!map) {
      await AsyncStorage.removeItem(SOLO_MYMAP_KEY);
    } else {
      await AsyncStorage.setItem(SOLO_MYMAP_KEY, JSON.stringify(map));
    }
  } catch {
    // Non-fatal
  }
}

import type { FeatureCollection, Point } from 'geojson';

/**
 * Accurate geographic coordinates & Vietnamese sovereignty labels
 * for Hoang Sa (Paracel Islands), Truong Sa (Spratly Islands), and Bien Dong.
 */
export const VIETNAM_ARCHIPELAGO_LABELS: FeatureCollection<
  Point,
  { name: string; kind: 'archipelago' | 'sea' | 'island' }
> = {
  type: 'FeatureCollection',
  features: [
    // Primary Archipelago Labels (visible from national zoom z3+)
    {
      type: 'Feature',
      properties: {
        name: 'Quần đảo Hoàng Sa\n(Việt Nam)',
        kind: 'archipelago',
      },
      geometry: { type: 'Point', coordinates: [112.0, 16.5] },
    },
    {
      type: 'Feature',
      properties: {
        name: 'Quần đảo Trường Sa\n(Việt Nam)',
        kind: 'archipelago',
      },
      geometry: { type: 'Point', coordinates: [114.2, 9.8] },
    },
    {
      type: 'Feature',
      properties: {
        name: 'BIỂN ĐÔNG',
        kind: 'sea',
      },
      geometry: { type: 'Point', coordinates: [113.4, 13.4] },
    },

    // Key islands of Hoang Sa (visible when zooming closer z6+)
    {
      type: 'Feature',
      properties: { name: 'Đảo Phú Lâm', kind: 'island' },
      geometry: { type: 'Point', coordinates: [112.338, 16.834] },
    },
    {
      type: 'Feature',
      properties: { name: 'Đảo Hoàng Sa', kind: 'island' },
      geometry: { type: 'Point', coordinates: [111.611, 16.533] },
    },
    {
      type: 'Feature',
      properties: { name: 'Đảo Tri Tôn', kind: 'island' },
      geometry: { type: 'Point', coordinates: [111.204, 15.784] },
    },
    {
      type: 'Feature',
      properties: { name: 'Đảo Quang Hòa', kind: 'island' },
      geometry: { type: 'Point', coordinates: [111.711, 16.447] },
    },

    // Key islands of Truong Sa (visible when zooming closer z6+)
    {
      type: 'Feature',
      properties: { name: 'Thị trấn Trường Sa', kind: 'island' },
      geometry: { type: 'Point', coordinates: [111.919, 8.644] },
    },
    {
      type: 'Feature',
      properties: { name: 'Đảo Song Tử Tây', kind: 'island' },
      geometry: { type: 'Point', coordinates: [114.331, 11.428] },
    },
    {
      type: 'Feature',
      properties: { name: 'Đảo Sinh Tồn', kind: 'island' },
      geometry: { type: 'Point', coordinates: [114.329, 9.885] },
    },
    {
      type: 'Feature',
      properties: { name: 'Đảo Nam Yết', kind: 'island' },
      geometry: { type: 'Point', coordinates: [114.365, 10.179] },
    },
    {
      type: 'Feature',
      properties: { name: 'Đảo Sơn Ca', kind: 'island' },
      geometry: { type: 'Point', coordinates: [114.478, 10.376] },
    },
    {
      type: 'Feature',
      properties: { name: 'Đảo An Bang', kind: 'island' },
      geometry: { type: 'Point', coordinates: [112.904, 7.891] },
    },
  ],
};

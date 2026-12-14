export const VIETNAM_SOVEREIGNTY_GEOJSON = {
  type: 'FeatureCollection' as const,
  features: [
    {
      type: 'Feature' as const,
      properties: { name: 'Quần đảo Hoàng Sa\n(Việt Nam)', kind: 'archipelago' },
      geometry: { type: 'Point' as const, coordinates: [112.0, 16.5] },
    },
    {
      type: 'Feature' as const,
      properties: { name: 'Quần đảo Trường Sa\n(Việt Nam)', kind: 'archipelago' },
      geometry: { type: 'Point' as const, coordinates: [114.2, 9.8] },
    },
    {
      type: 'Feature' as const,
      properties: { name: 'BIỂN ĐÔNG', kind: 'sea' },
      geometry: { type: 'Point' as const, coordinates: [113.4, 13.4] },
    },
    {
      type: 'Feature' as const,
      properties: { name: 'Đảo Phú Lâm', kind: 'island' },
      geometry: { type: 'Point' as const, coordinates: [112.338, 16.834] },
    },
    {
      type: 'Feature' as const,
      properties: { name: 'Đảo Hoàng Sa', kind: 'island' },
      geometry: { type: 'Point' as const, coordinates: [111.611, 16.533] },
    },
    {
      type: 'Feature' as const,
      properties: { name: 'Thị trấn Trường Sa', kind: 'island' },
      geometry: { type: 'Point' as const, coordinates: [111.919, 8.644] },
    },
    {
      type: 'Feature' as const,
      properties: { name: 'Đảo Song Tử Tây', kind: 'island' },
      geometry: { type: 'Point' as const, coordinates: [114.331, 11.428] },
    },
    {
      type: 'Feature' as const,
      properties: { name: 'Đảo Sinh Tồn', kind: 'island' },
      geometry: { type: 'Point' as const, coordinates: [114.329, 9.885] },
    },
  ],
};

import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import QRCode from 'qrcode';
import Svg, { Rect } from 'react-native-svg';

interface Props {
  value: string;
  size?: number;
}

export function QrCodeSvg({ value, size = 148 }: Props) {
  const { modules, moduleCount } = useMemo(() => {
    const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const cells: Array<{ x: number; y: number }> = [];
    for (let y = 0; y < count; y++) {
      for (let x = 0; x < count; x++) {
        if (qr.modules.get(x, y)) {
          cells.push({ x, y });
        }
      }
    }
    return { modules: cells, moduleCount: count };
  }, [value]);

  const cellSize = size / moduleCount;

  return (
    <View style={[styles.wrap, { width: size + 16, height: size + 16 }]}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Rect x={0} y={0} width={size} height={size} fill="#FFFFFF" />
        {modules.map((m) => (
          <Rect
            key={`${m.x}_${m.y}`}
            x={m.x * cellSize}
            y={m.y * cellSize}
            width={cellSize + 0.35}
            height={cellSize + 0.35}
            fill="#06080D"
          />
        ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

import { View, Text } from 'react-native';
import { Svg, Rect } from 'react-native-svg';
import { encodeCode128 } from '../utils/barcode';

export default function BarcodeCode128({
  value,
  width = 260,
  height = 92,
  showText = true,
  textStyle,
}) {
  const binary = encodeCode128(value);
  if (!binary) return null;

  const moduleWidth = width / binary.length;
  const rects = [];
  let runStart = 0;
  for (let i = 0; i < binary.length; i += 1) {
    if (binary[i] === '1') {
      if (i === 0 || binary[i - 1] === '0') runStart = i;
      if (i === binary.length - 1 || binary[i + 1] === '0') {
        rects.push(
          <Rect
            key={`${runStart}-${i}`}
            x={runStart * moduleWidth}
            y={0}
            width={(i - runStart + 1) * moduleWidth}
            height={height}
            fill="#000000"
          />
        );
      }
    }
  }

  return (
    <View style={{ alignItems: 'center', backgroundColor: '#FFFFFF', width: '100%' }}>
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <Rect x={0} y={0} width={width} height={height} fill="#FFFFFF" />
        {rects}
      </Svg>
      {showText && (
        <Text
          numberOfLines={1}
          style={[{ marginTop: 6, color: '#0F172A', fontSize: 12, fontWeight: '700' }, textStyle]}
        >
          {value}
        </Text>
      )}
    </View>
  );
}

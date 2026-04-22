import React from 'react';
import Svg, { Circle, Line, Polygon } from 'react-native-svg';

type Props = {
  size?: number;
};

export default function BatecoLogoSvg({ size = 92 }: Props) {
  const stroke = '#0077EE';
  const green = '#8AD64A';
  const red = '#FF2A2A';
  const c = size / 2;
  const r = size * 0.47;
  const top = size * 0.07;
  const left = size * 0.14;
  const right = size * 0.86;
  const bottom = size * 0.84;
  const midX = c;
  const midY = size * 0.54;

  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <Circle cx={c} cy={c} r={r} stroke={stroke} strokeWidth={size * 0.04} fill="none" />
      <Line x1={c} y1={top} x2={midX} y2={midY} stroke={stroke} strokeWidth={size * 0.04} />
      <Line x1={left} y1={bottom} x2={midX} y2={midY} stroke={stroke} strokeWidth={size * 0.04} />
      <Line x1={right} y1={bottom} x2={midX} y2={midY} stroke={stroke} strokeWidth={size * 0.04} />
      <Line x1={c} y1={top} x2={left} y2={bottom} stroke={stroke} strokeWidth={size * 0.04} />
      <Line x1={c} y1={top} x2={right} y2={bottom} stroke={stroke} strokeWidth={size * 0.04} />
      <Polygon
        points={`${size * 0.52},${size * 0.36} ${size * 0.68},${size * 0.28} ${size * 0.68},${size * 0.5} ${size * 0.52},${size * 0.58}`}
        fill={green}
      />
      <Polygon
        points={`${size * 0.52},${size * 0.58} ${size * 0.52},${size * 0.8} ${size * 0.74},${size * 0.8} ${size * 0.74},${size * 0.5}`}
        fill={green}
      />
      <Circle cx={midX} cy={midY} r={size * 0.05} fill={red} />
    </Svg>
  );
}

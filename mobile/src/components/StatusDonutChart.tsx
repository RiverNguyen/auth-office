import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { G, Circle } from 'react-native-svg';
import { LightColors, DarkColors, Colors, Radius } from '../theme';
import { useTheme } from '../state/ThemeContext';

interface DonutChartData {
  total: number;
  signed: number;
  published: number;
  pending: number;
  rejected: number;
  overdue: number;
}

interface StatusDonutChartProps {
  data: DonutChartData;
}

export default function StatusDonutChart({ data }: StatusDonutChartProps) {
  const { isDark } = useTheme();
  const colors = isDark ? DarkColors : LightColors;

  const chartData = [
    { label: 'Đã ký', value: data.signed, color: colors.success },
    { label: 'Ban hành', value: data.published, color: colors.orange },
    { label: 'Đang xử lý', value: data.pending, color: colors.warning },
    { label: 'Bị từ chối', value: data.rejected, color: colors.error },
    { label: 'Quá hạn', value: data.overdue, color: colors.violet },
  ];

  const totalValue = chartData.reduce((acc, item) => acc + item.value, 0) || 1;
  const size = 140; // Reduced from 160
  const strokeWidth = 22; // Slightly reduced
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let currentOffset = 0;

  return (
    <View style={[s.container, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text style={[s.title, { color: colors.textPrimary }]}>Tỷ trọng trạng thái văn bản</Text>
      
      <View style={s.content}>
        {/* Chart Side */}
        <View style={[s.chartWrap, { width: size, height: size }]}>
          <Svg width={size} height={size}>
            <G rotation="-90" origin={`${size/2}, ${size/2}`}>
              <Circle
                cx="50%"
                cy="50%"
                r={radius}
                stroke={colors.borderLight}
                strokeWidth={strokeWidth}
                fill="transparent"
              />
              
              {chartData.map((item, index) => {
                if (item.value === 0) return null;
                const percentage = (item.value / totalValue) * 100;
                const strokeDashoffset = circumference - (circumference * percentage) / 100;
                const rotation = (currentOffset / 100) * 360;
                currentOffset += percentage;

                return (
                  <Circle
                    key={index}
                    cx="50%"
                    cy="50%"
                    r={radius}
                    stroke={item.color}
                    strokeWidth={strokeWidth}
                    strokeDasharray={`${circumference} ${circumference}`}
                    strokeDashoffset={strokeDashoffset}
                    strokeLinecap="butt"
                    fill="transparent"
                    transform={`rotate(${rotation}, ${size/2}, ${size/2})`}
                  />
                );
              })}
            </G>
          </Svg>
          <View style={s.centerInfo}>
             <Text style={[s.centerMsg, { color: colors.textMuted }]}>Tỷ trọng</Text>
          </View>
        </View>

        {/* Legend Side */}
        <View style={s.legend}>
           <LegendItem label="Tổng số" value={data.total} color={colors.primary} colors={colors} bold />
           <LegendItem label="Đã ký" value={data.signed} color={colors.success} colors={colors} />
           <LegendItem label="Ban hành" value={data.published} color={colors.orange} colors={colors} />
           <LegendItem label="Đang xử lý" value={data.pending} color={colors.warning} colors={colors} />
           <LegendItem label="Bị từ chối" value={data.rejected} color={colors.error} colors={colors} />
           <LegendItem label="Quá hạn" value={data.overdue} color={colors.violet} colors={colors} />
        </View>
      </View>
    </View>
  );
}

function LegendItem({ label, value, color, colors, bold }: any) {
  return (
    <View style={[s.legendRow, { borderColor: colors.borderLight }, bold && { borderBottomWidth: 2, borderBottomColor: colors.border }]}>
      <View style={s.legendLeft}>
        <View style={[s.legendDot, { backgroundColor: color }]} />
        <Text style={[s.legendLabel, { color: colors.textPrimary }, bold && { fontWeight: '800', color: colors.textPrimary }]} numberOfLines={1}>{label}</Text>
      </View>
      <Text style={[s.legendValue, { color: colors.textPrimary }, bold && { fontWeight: '900' }]}>{value}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  container: { padding: 20, borderRadius: Radius.xl, borderWidth: 1, marginTop: 18 },
  title: { fontSize: 18, fontWeight: '800', marginBottom: 24 },
  content: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chartWrap: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  centerInfo: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  centerMsg: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  legend: { flex: 1, marginLeft: 30, gap: 4 },
  legendRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6, borderBottomWidth: 1 },
  legendLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendLabel: { fontSize: 14, fontWeight: '500', flex: 1 },
  legendValue: { fontSize: 15, fontWeight: '800', marginLeft: 10 },
});


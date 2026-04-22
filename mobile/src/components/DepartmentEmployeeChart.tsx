import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import Svg, { Rect, G, Text as SvgText } from 'react-native-svg';
import { LightColors, DarkColors, Radius } from '../theme';
import { useTheme } from '../state/ThemeContext';

interface DeptData {
  deptId: number;
  deptName: string;
  employeeCount?: number;
  total?: number;
}

interface DepartmentEmployeeChartProps {
  data: DeptData[];
  mode?: 'personnel' | 'documents';
}

export default function DepartmentEmployeeChart({ data, mode = 'personnel' }: DepartmentEmployeeChartProps) {
  const { isDark } = useTheme();
  const colors = isDark ? DarkColors : LightColors;

  const isPersonnel = mode === 'personnel';
  const getValue = (item: DeptData) => (isPersonnel ? item.employeeCount : item.total) || 0;

  const totalValue = data.reduce((acc, item) => acc + getValue(item), 0);
  
  // Sort by value descending
  const sortedData = [...data]
    .filter(d => getValue(d) > 0)
    .sort((a, b) => getValue(b) - getValue(a));

  const chartHeight = Math.max(200, sortedData.length * 45 + 40);
  const barHeight = 22;
  const barGap = 23;
  const maxCount = Math.max(...sortedData.map(d => getValue(d)), 1);
  const chartWidth = 320; // Reference width for SVG calculation
  const labelWidth = 220; // Tăng lên để chứa được tên phòng ban dài
  const svgWidth = chartWidth + labelWidth + 46;

  return (
    <View style={[s.container, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={s.header}>
        <Text style={[s.title, { color: colors.textPrimary }]}>{isPersonnel ? 'Nhân sự theo phòng ban' : 'Văn bản theo phòng ban'}</Text>
        <View style={[s.totalBadge, { backgroundColor: colors.primary + '15' }]}>
            <Text style={[s.totalText, { color: colors.primary }]}>Tổng: {totalValue}</Text>
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.chartScrollContent}
      >
        <Svg width={svgWidth} height={chartHeight} viewBox={`-10 0 ${svgWidth} ${chartHeight}`}>
          {sortedData.map((item, index) => {
            const count = getValue(item);
            const barWidth = (count / maxCount) * chartWidth;
            const y = index * (barHeight + barGap) + 20;

            const deptName = item.deptName || 'N/A';

            return (
              <G key={item.deptId}>
                {/* Department Label */}
                <SvgText
                  x={labelWidth - 10}
                  y={y + barHeight / 2 + 5}
                  fontSize="12.5"
                  fill={colors.textSecondary}
                  textAnchor="end"
                  fontWeight="600"
                >
                  { deptName.length > 32 ? deptName.substring(0, 30) + '..' : deptName }
                </SvgText>

                {/* Background track */}
                <Rect
                    x={labelWidth}
                    y={y}
                    width={chartWidth}
                    height={barHeight}
                    rx="4"
                    fill={isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)'}
                />

                {/* Actual bar */}
                <Rect
                  x={labelWidth}
                  y={y}
                  width={barWidth}
                  height={barHeight}
                  fill={colors.primary}
                  rx="4"
                />

                {/* Count text */}
                <SvgText
                  x={labelWidth + barWidth + 8}
                  y={y + barHeight / 2 + 5}
                  fontSize="13"
                  fill={colors.textPrimary}
                  fontWeight="800"
                >
                  {count}
                </SvgText>
              </G>
            );
          })}
        </Svg>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  container: { padding: 20, borderRadius: Radius.xl, borderWidth: 1, marginTop: 18, width: '100%' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  title: { fontSize: 18, fontWeight: '800' },
  totalBadge: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: Radius.full },
  totalText: { fontSize: 13, fontWeight: '900' },
  chartScrollContent: { paddingRight: 6 },
});

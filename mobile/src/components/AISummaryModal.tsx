import React from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../state/ThemeContext';
import { LightColors, DarkColors, Radius, Spacing } from '../theme';

interface SummaryMetaRow { label: string; value: string; }
interface SummarySection { title: string; points: string[]; }
interface SummaryChartPoint { label: string; value: number; }

interface AISummaryProps {
  visible: boolean;
  onClose: () => void;
  loading: boolean;
  summaryText: string;
  chartData?: SummaryChartPoint[];
  chartTitle?: string;
}

const SUMMARY_CHART_COLORS = ['#2563eb', '#0284c7', '#0d9488', '#65a30d', '#d97706', '#dc2626', '#7c3aed', '#db2777'];

export default function AISummaryModal({
  visible,
  onClose,
  loading,
  summaryText,
  chartData,
  chartTitle,
}: AISummaryProps) {
  const { isDark } = useTheme();
  const colors = isDark ? DarkColors : LightColors;
  const { width } = useWindowDimensions();

  const parseStructuredSummary = (raw: string): { metaRows: SummaryMetaRow[]; sections: SummarySection[] } => {
    const text = String(raw ?? '').replace(/\r/g, '').trim();
    if (!text) return { metaRows: [], sections: [] };

    const metaRows: SummaryMetaRow[] = [];
    const sections: SummarySection[] = [];
    
    // Parse Meta Information
    const metaMatch = text.match(/Thông tin văn bản:\s*([\s\S]*?)(?:\n{2,}\s*Nội dung chính:|\n\s*Nội dung chính:|$)/i);
    if (metaMatch) {
      metaMatch[1].split('\n').forEach(line => {
        const cleaned = line.replace(/^[-*•]\s*/, '').trim();
        if (!cleaned) return;
        const idx = cleaned.indexOf(':');
        if (idx > 0) {
          metaRows.push({ label: cleaned.slice(0, idx).trim(), value: cleaned.slice(idx + 1).trim() || '—' });
        }
      });
    }

    // Parse Sections
    const bodyMatch = text.match(/Nội dung chính:\s*([\s\S]*)$/i);
    const bodyText = bodyMatch ? bodyMatch[1].trim() : text;
    const lines = bodyText.split('\n').map(l => l.trim()).filter(Boolean);
    
    let current: SummarySection | null = null;
    lines.forEach(line => {
      const numbered = line.match(/^(\d+)\.\s+(.+)$/);
      if (numbered) {
        if (current) sections.push(current);
        current = { title: numbered[2].trim(), points: [] };
      } else if (line.match(/^[-*•]\s+(.+)$/)) {
        if (!current) current = { title: 'Tóm tắt', points: [] };
        current.points.push(line.replace(/^[-*•]\s+/, '').trim());
      } else if (current) {
        current.points.push(line);
      } else {
        current = { title: 'Tóm tắt', points: [line] };
      }
    });
    if (current) sections.push(current);

    return { metaRows, sections };
  };

  const { metaRows, sections } = parseStructuredSummary(summaryText);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.overlay}>
        <View style={[s.card, { backgroundColor: colors.card, maxHeight: '85%' }]}>
          <View style={[s.header, { borderBottomColor: colors.border }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={[s.iconBox, { backgroundColor: colors.primaryBg }]}>
                <Ionicons name="sparkles" size={20} color={colors.primary} />
              </View>
              <Text style={[s.title, { color: colors.textPrimary }]}>Tóm tắt nội dung AI</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={s.closeBtn}>
              <Ionicons name="close" size={24} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView style={s.body} contentContainerStyle={{ padding: 20 }} showsVerticalScrollIndicator={false}>
            {loading ? (
              <View style={s.loadingContainer}>
                <ActivityIndicator size="large" color={colors.primary} />
                <Text style={[s.loadingText, { color: colors.textSecondary }]}>Đang phân tích nội dung...</Text>
              </View>
            ) : (
              <>
                {metaRows.length > 0 && (
                  <View style={[s.metaBox, { backgroundColor: isDark ? '#ffffff05' : '#f8fafc', borderColor: colors.border }]}>
                    {metaRows.map((row, i) => {
                      return (
                        <View key={i} style={[s.metaRow, { borderBottomColor: colors.borderLight }]}>
                          <Text style={[s.metaLabel, { color: colors.textSecondary }]}>{row.label}</Text>
                          <Text style={[s.metaValue, { color: colors.textPrimary }]}>{row.value}</Text>
                        </View>
                      );
                    })}
                  </View>
                )}

                {sections.map((sec, i) => {
                  return (
                    <View key={i} style={s.section}>
                      <Text style={[s.sectionTitle, { color: colors.primary }]}>{sec.title}</Text>
                      {sec.points.map((p, j) => {
                        return (
                          <View key={j} style={s.bulletRow}>
                            <View style={[s.bullet, { backgroundColor: colors.primary }]} />
                            <Text style={[s.bulletText, { color: colors.textPrimary }]}>{p}</Text>
                          </View>
                        );
                      })}
                    </View>
                  );
                })}

                {chartData && chartData.length > 0 && (
                  <View style={[s.chartBox, { backgroundColor: isDark ? '#ffffff05' : '#f8fafc', borderColor: colors.border }]}>
                    <Text style={[s.chartTitle, { color: colors.textPrimary }]}>{chartTitle || 'Thống kê chính'}</Text>
                    {chartData.map((p, i) => {
                      return (
                        <View key={i} style={s.barItem}>
                          <Text style={[s.barLabel, { color: colors.textSecondary }]}>{p.label}</Text>
                          <View style={[s.barBg, { backgroundColor: colors.borderLight }]}>
                            <View 
                              style={[
                                s.barFill, 
                                { 
                                  width: `${Math.min(100, p.value)}%`, 
                                  backgroundColor: SUMMARY_CHART_COLORS[i % SUMMARY_CHART_COLORS.length] 
                                }
                              ]} 
                            />
                          </View>
                          <Text style={[s.barVal, { color: colors.textMuted }]}>{p.value}%</Text>
                        </View>
                      );
                    })}
                  </View>
                )}

                {!summaryText && !loading && (
                  <Text style={[s.emptyText, { color: colors.textMuted }]}>Không thể phân tích nội dung văn bản này.</Text>
                )}
              </>
            )}
          </ScrollView>

          <View style={[s.footer, { borderTopColor: colors.border }]}>
            <TouchableOpacity style={[s.closeFooterBtn, { backgroundColor: colors.primary }]} onPress={onClose}>
              <Text style={s.closeFooterBtnText}>Đóng</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  card: { borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1 },
  iconBox: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '800' },
  closeBtn: { padding: 4 },
  body: { flexGrow: 1 },
  loadingContainer: { paddingVertical: 60, alignItems: 'center' },
  loadingText: { marginTop: 16, fontSize: 14, fontWeight: '600' },
  
  metaBox: { borderRadius: Radius.lg, borderWidth: 1, marginBottom: 20 },
  metaRow: { flexDirection: 'row', padding: 12, borderBottomWidth: 1 },
  metaLabel: { width: 100, fontSize: 13, fontWeight: '800' },
  metaValue: { flex: 1, fontSize: 13, lineHeight: 18 },
  
  section: { marginBottom: 20 },
  sectionTitle: { fontSize: 15, fontWeight: '900', marginBottom: 12 },
  bulletRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 10, gap: 10 },
  bullet: { width: 6, height: 6, borderRadius: 3, marginTop: 7 },
  bulletText: { flex: 1, fontSize: 14, lineHeight: 22 },
  
  chartBox: { borderRadius: Radius.lg, padding: 16, borderWidth: 1, marginTop: 10 },
  chartTitle: { fontSize: 15, fontWeight: '900', textAlign: 'center', marginBottom: 16 },
  barItem: { marginBottom: 12 },
  barLabel: { fontSize: 13, marginBottom: 6, fontWeight: '700' },
  barBg: { height: 8, borderRadius: 4, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 4 },
  barVal: { fontSize: 12, alignSelf: 'flex-end', marginTop: 4, fontWeight: '800' },
  
  emptyText: { textAlign: 'center', padding: 40, fontStyle: 'italic' },
  
  footer: { padding: 16, borderTopWidth: 1 },
  closeFooterBtn: { paddingVertical: 14, borderRadius: Radius.md, alignItems: 'center' },
  closeFooterBtnText: { color: '#fff', fontSize: 15, fontWeight: '800' },
});

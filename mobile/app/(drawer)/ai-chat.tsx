import React, { useState, useRef, useEffect } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets, SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { openDocumentDetail } from '../../src/utils/documentNavigation';
import { useNavigation, DrawerActions } from '@react-navigation/native';
import { useTheme } from '../../src/state/ThemeContext';
import { LightColors, DarkColors, Radius, Spacing } from '../../src/theme';
import OfflineBanner from '../../src/components/OfflineBanner';
import { hapticSuccess, hapticTap } from '../../src/utils/feedback';
import MainBottomTabs from '../../src/components/MainBottomTabs';
import { useAuth } from '../../src/state/AuthContext';

import aiService from '../../src/services/aiService';
import documentService from '../../src/services/documentService';
import documentTypeService, { DocumentType } from '../../src/services/documentTypeService';
import signatureService from '../../src/services/signatureService';

type ChatMessageKind = 'text' | 'documents' | 'doc-types' | 'summary-chart';

interface SummaryChartPoint { label: string; value: number; }
interface SummaryMetaRow { label: string; value: string; }
interface SummarySection { title: string; points: string[]; }

interface LookupDocument {
  id: number;
  title: string;
  documentNumber?: string;
  status?: string;
  documentTypeName?: string;
  creatorName?: string;
  updatedAt?: string;
  actionAt?: string;
  actionLabel?: string;
  actionKind?: string;
}

interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  time: string;
  kind?: ChatMessageKind;
  documents?: LookupDocument[];
  docTypes?: DocumentType[];
  chartTitle?: string;
  chartData?: SummaryChartPoint[];
  summaryMeta?: SummaryMetaRow[];
  summarySections?: SummarySection[];
}

interface ChatSession {
  id: number;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

const formatTime = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const formatDate = (d: Date) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;

const createWelcomeMessage = (displayName?: string): ChatMessage => ({
  id: Date.now(),
  role: 'assistant',
  text: `${displayName ? `Xin chào ${displayName}! ` : 'Xin chào! '}Tôi là trợ lý AI của BATECO E-Office. Bạn có thể hỏi tôi về quy trình văn bản, tra cứu hồ sơ, hoặc hướng dẫn sử dụng hệ thống.`,
  time: formatTime(new Date()),
});

const createSession = (id: number, displayName?: string): ChatSession => ({
  id, title: 'Cuộc trò chuyện mới', createdAt: id, updatedAt: Date.now(),
  messages: [createWelcomeMessage(displayName)],
});

/** Khoảng trống cho thanh tab nổi (MainBottomTabs) khi bàn phím đóng */
const TAB_DOCK_CLEARANCE = 76;

export default function AIChatScreen() {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const navigation = useNavigation();
  const { user: currentUser } = useAuth();
  const { isDark } = useTheme();
  const colors = isDark ? DarkColors : LightColors;
  const userDisplayName = String(currentUser?.fullName ?? (currentUser as any)?.username ?? '').trim();

  const [sessions, setSessions] = useState<ChatSession[]>(() => [createSession(Date.now(), userDisplayName)]);
  const [activeSessionId, setActiveSessionId] = useState<number>(() => sessions[0]?.id ?? Date.now());
  const [messages, setMessages] = useState<ChatMessage[]>(() => sessions[0]?.messages ?? [createWelcomeMessage(userDisplayName)]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [docTypes, setDocTypes] = useState<DocumentType[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const drawerWidth = Math.min(width * 0.78, 320);
  const [historyAnim] = useState(new Animated.Value(-drawerWidth));

  const toggleHistory = (open: boolean) => {
    setHistoryOpen(open);
    Animated.timing(historyAnim, {
      toValue: open ? 0 : -drawerWidth,
      duration: 300,
      useNativeDriver: true,
    }).start();
  };

  const deleteSession = (id: number) => {
    Alert.alert(
      'Xóa hội thoại',
      'Bạn có chắc chắn muốn xóa cuộc hội thoại này không?',
      [
        { text: 'Hủy', style: 'cancel' },
        { 
          text: 'Xóa', 
          style: 'destructive', 
          onPress: async () => {
            setSessions(prev => {
              const next = prev.filter(s => s.id !== id);
              if (next.length === 0) {
                const fallback = createSession(Date.now(), userDisplayName);
                setActiveSessionId(fallback.id);
                setMessages(fallback.messages);
                return [fallback];
              }
              if (id === activeSessionId) {
                setActiveSessionId(next[0].id);
                setMessages(next[0].messages);
              }
              return next;
            });
            hapticSuccess();
          } 
        }
      ]
    );
  };

  const listRef = useRef<FlatList>(null);
  const isHydratingHistoryRef = useRef(false);

  useEffect(() => {
    documentTypeService.getDocTypes({ limit: 200 }).then((res: any) => {
      const list = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [];
      setDocTypes(list.filter((d: any) => d.status === 'active'));
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const loadHistory = async () => {
      try {
        const response = await aiService.getHistory();
        const rawSessions = Array.isArray(response?.sessions) ? response.sessions : [];
        const norm = rawSessions.map((s: any, idx: number) => {
          const id = Number.isFinite(Number(s?.id)) ? Number(s.id) : Date.now() + idx;
          return {
            id,
            title: s?.title || 'Cuộc trò chuyện mới',
            createdAt: Number(s?.createdAt) || id,
            updatedAt: Number(s?.updatedAt) || id,
            messages: Array.isArray(s?.messages) && s.messages.length > 0 ? s.messages : [createWelcomeMessage(userDisplayName)]
          } as ChatSession;
        }).sort((a,b) => b.createdAt - a.createdAt);
        
        const loaded = norm.length > 0 ? norm : [createSession(Date.now(), userDisplayName)];
        isHydratingHistoryRef.current = true;
        setSessions(loaded);
        setActiveSessionId(loaded[0].id);
        setMessages(loaded[0].messages);
        setTimeout(() => isHydratingHistoryRef.current = false, 0);
      } catch {
        const fallback = [createSession(Date.now(), userDisplayName)];
        setSessions(fallback);
      }
    };
    loadHistory();
  }, [currentUser?.id, userDisplayName]);

  useEffect(() => {
    if (isHydratingHistoryRef.current || !currentUser?.id) return;
    const timer = setTimeout(() => {
      aiService.saveHistory(sessions as any).catch(() => {});
    }, 1000);
    return () => clearTimeout(timer);
  }, [sessions, currentUser?.id]);

  const isSwitchingSessionRef = useRef(false);

  useEffect(() => {
    if (isHydratingHistoryRef.current || isSwitchingSessionRef.current || !activeSessionId) return;
    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== activeSessionId) return s;
        const firstUser = messages.find((m) => m.role === 'user')?.text?.trim();
        const title = (firstUser && s.title === 'Cuộc trò chuyện mới') ? firstUser.slice(0, 42) : s.title;
        return { ...s, title: title || 'Cuộc trò chuyện mới', updatedAt: Date.now(), messages };
      })
    );
  }, [messages]);

  useEffect(() => {
    if (!activeSessionId) return;
    setTimeout(() => {
        listRef.current?.scrollToEnd({ animated: true });
    }, 500);
  }, [activeSessionId]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (e) => {
      setKeyboardVisible(true);
      setKeyboardHeight(e.endCoordinates.height);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardVisible(false);
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const createNewSession = () => {
    if (loading) return;
    const id = Date.now();
    const newSession = createSession(id, userDisplayName);
    
    isSwitchingSessionRef.current = true;
    setSessions((prev) => [newSession, ...prev]);
    setActiveSessionId(id);
    setMessages(newSession.messages);
    setInput('');
    setHistoryOpen(false);
    setTimeout(() => { isSwitchingSessionRef.current = false; }, 100);
  };

  const openSession = (id: number) => {
    if (loading || id === activeSessionId) {
       setHistoryOpen(false);
       return;
    }
    const selected = sessions.find((s) => s.id === id);
    if (!selected) return;
    
    isSwitchingSessionRef.current = true;
    setActiveSessionId(id);
    setMessages(selected.messages);
    setHistoryOpen(false);
    setTimeout(() => { isSwitchingSessionRef.current = false; }, 1000);
  };

  const normalizeDocs = (rows: any[]): LookupDocument[] => rows.map((row) => {
    const d = row?.Document ?? row;
    return {
      id: Number(d?.id), title: String(d?.title ?? ''), documentNumber: d?.documentNumber,
      status: d?.status, documentTypeName: d?.DocumentType?.name, creatorName: d?.Creator?.fullName,
      updatedAt: d?.updatedAt, actionAt: d?.myWorkflowActedAt || d?.actionAt || d?.updatedAt,
      actionLabel: d?.myWorkflowActionLabel || d?.actionLabel, actionKind: d?.myWorkflowActionKind || d?.actionKind
    };
  }).filter((d) => d.id && d.title);

  const fetchMySignedDocuments = async (): Promise<LookupDocument[]> => {
    const combined: LookupDocument[] = [];
    try {
      const pendingRes = await signatureService.getPendingSigns();
      const rows = Array.isArray(pendingRes) ? pendingRes : [];
      combined.push(...rows.map((item: any) => {
        const d = item?.Document ?? item;
        return {
          id: Number(d?.id), title: String(d?.title ?? ''), documentNumber: d?.documentNumber,
          status: d?.status, actionKind: 'digital_sign', actionAt: d?.createdAt || '', actionLabel: 'Chờ ký số',
        } as LookupDocument;
      }).filter(d => d.id && d.title).slice(0, 10));
    } catch {}
    try {
      const workflowRes: any = await documentService.getDocuments({ filterType: 'outgoing', page: 1, limit: 20 });
      const rows = Array.isArray(workflowRes?.data) ? workflowRes.data : [];
      combined.push(...normalizeDocs(rows).filter(d => Boolean(d.actionAt || d.actionLabel)).map(d => ({ ...d, actionKind: 'workflow_sign', actionLabel: d.actionLabel || 'Ký duyệt'})).slice(0, 10));
    } catch {}
    
    const seen = new Set<string>();
    return combined.filter(d => {
      const k = `${d.id}-${d.actionKind}`;
      if(seen.has(k)) return false; seen.add(k); return true;
    }).slice(0, 15);
  };

  const lookupDocuments = async (params: any) => {
    const res: any = await documentService.getDocuments({ ...params, limit: 10, page: 1 });
    const rows = Array.isArray(res?.data) ? res.data : [];
    return normalizeDocs(rows).slice(0, 8);
  };

  const parseStructuredSummary = (raw: string): { metaRows: SummaryMetaRow[]; sections: SummarySection[] } => {
    const text = String(raw ?? '').replace(/\r/g, '').trim();
    if (!text) return { metaRows: [], sections: [] };

    const metaRows: SummaryMetaRow[] = [];
    const sections: SummarySection[] = [];
    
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

  const summarizeDocument = async (doc: LookupDocument) => {
    try {
      setLoading(true);
      const res = await aiService.summarize(doc.id);
      const isChart = res.format === 'chart' && Array.isArray(res.chartData) && res.chartData.length > 1;
      const parsed = parseStructuredSummary(res.summary || '');
      const aiMsg: ChatMessage = {
        id: Date.now() + 7, role: 'assistant', kind: isChart ? 'summary-chart' : 'text',
        text: isChart ? `Tóm tắt văn bản ${doc.documentNumber ? `${doc.documentNumber} - ` : ''}${doc.title}` : `Tóm tắt văn bản ${doc.documentNumber ? `${doc.documentNumber} - ` : ''}${doc.title}:\n\n${res.summary || 'Không có nội dung tóm tắt.'}`,
        summaryMeta: parsed.metaRows, summarySections: parsed.sections,
        chartTitle: isChart ? (res.chartTitle || 'Biểu đồ số liệu chính') : undefined,
        chartData: isChart ? res.chartData : undefined,
        time: formatTime(new Date()),
      };
      setMessages(prev => [...prev, aiMsg]);
    } catch {
      setMessages(prev => [...prev, { id: Date.now(), role: 'assistant', text: `Không thể tóm tắt văn bản ${doc.title}.`, time: formatTime(new Date()) }]);
    } finally {
      setLoading(false);
    }
  };

  const sendMessage = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text) return;
    hapticTap();
    const userMsg: ChatMessage = { id: Date.now(), role: 'user', text, time: formatTime(new Date()) };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setLoading(true);
    
    setTimeout(() => listRef.current?.scrollToEnd({animated:true}), 100);

    const normText = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    
    try {
      if (normText.includes('van ban nao toi da ky') || normText.includes('van ban toi ky')) {
        const docs = await fetchMySignedDocuments();
        if (docs.length === 0) throw new Error('EMPTY');
        setMessages(prev => [...prev, { id: Date.now()+1, role: 'assistant', kind: 'documents', text: 'Danh sách văn bản bạn đã ký:', documents: docs, time: formatTime(new Date()) }]);
      } else if (normText.includes('van ban nao dang cho toi') || normText.includes('van ban cho toi xy ly')) {
        const docs = await lookupDocuments({ filterType: 'incoming', status: 'reviewing' });
        if (docs.length === 0) throw new Error('EMPTY');
        setMessages(prev => [...prev, { id: Date.now()+1, role: 'assistant', kind: 'documents', text: 'Văn bản đang chờ bạn thực hiện:', documents: docs, time: formatTime(new Date()) }]);
      } else if (normText.includes('tra cuu vb duoc gui den') || normText.includes('van ban gui den')) {
        const docs = await lookupDocuments({ filterType: 'incoming' });
        if (docs.length === 0) throw new Error('EMPTY');
        setMessages(prev => [...prev, { id: Date.now()+1, role: 'assistant', kind: 'documents', text: 'Văn bản gửi đến cho bạn:', documents: docs, time: formatTime(new Date()) }]);
      } else if (normText.includes('van ban loai') || normText.includes('mau doan vien') || normText.includes('kieu loai')) {
        const foundTokens = docTypes.filter(d => normText.includes(d.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')) || normText.includes(d.code.toLowerCase()));
        if (foundTokens.length > 0) {
          setMessages(prev => [...prev, { id: Date.now()+1, role: 'assistant', kind: 'doc-types', text: 'Hệ thống tìm thấy những biểu mẫu này cho bạn:', docTypes: foundTokens, time: formatTime(new Date()) }]);
        } else {
          setMessages(prev => [...prev, { id: Date.now()+1, role: 'assistant', kind: 'doc-types', text: 'Dưới đây là một số biểu mẫu nổi bật:', docTypes: docTypes.slice(0, 4), time: formatTime(new Date()) }]);
        }
      } else {
        const res = await aiService.chat(text);
        let docsMsg: LookupDocument[] | undefined;
        if (res.documents && res.documents.length > 0) {
            docsMsg = normalizeDocs(res.documents);
        }
        setMessages(prev => [...prev, { id: Date.now()+1, role: 'assistant', kind: docsMsg && docsMsg.length > 0 ? 'documents' : 'text', text: res.answer || 'Xin lỗi, tôi không hiểu ý bạn.', documents: docsMsg, time: formatTime(new Date()) }]);
      }
    } catch (err: any) {
      if (err.message === 'EMPTY') {
        setMessages(prev => [...prev, { id: Date.now()+1, role: 'assistant', text: 'Không tìm thấy dữ liệu văn bản theo yêu cầu của bạn.', time: formatTime(new Date()) }]);
      } else {
        setMessages(prev => [...prev, { id: Date.now()+1, role: 'assistant', text: 'Hiện tại hệ thống AI đang bận, vui lòng thử lại sau ít phút.', time: formatTime(new Date()) }]);
      }
    } finally {
      setLoading(false);
      setTimeout(() => listRef.current?.scrollToEnd({animated:true}), 200);
    }
  };

  const renderMessageContent = (msg: ChatMessage) => {
    if (msg.kind === 'documents' && msg.documents && msg.documents.length > 0) {
      return (
        <View style={{ width: '100%', gap: 10 }}>
          <Text style={s.bubbleText}>{msg.text}</Text>
          {msg.documents.map(d => (
            <TouchableOpacity key={d.id} style={[s.cardItem, { backgroundColor: colors.card, borderColor: colors.border }]} onPress={() => openDocumentDetail(d.id, 'ai-chat')}>
              <View style={[s.cardIconBox, { backgroundColor: colors.primaryBg }]}><Ionicons name="document-text" size={18} color={colors.primary} /></View>
              <View style={{ flex: 1 }}>
                <Text style={[s.cardTitle, { color: colors.textPrimary }]}>{d.title}</Text>
                <Text style={[s.cardMeta, { color: colors.textMuted }]}>{d.documentNumber || `ID: ${d.id}`}</Text>
              </View>
              <TouchableOpacity onPress={() => summarizeDocument(d)} style={[s.smBtn, { backgroundColor: colors.primary }]}>
                <Ionicons name="sparkles" size={12} color="#fff" />
                <Text style={s.smBtnText}>AI</Text>
              </TouchableOpacity>
            </TouchableOpacity>
          ))}
        </View>
      );
    }
    if (msg.kind === 'doc-types' && msg.docTypes && msg.docTypes.length > 0) {
      return (
        <View style={{ width: '100%', gap: 10 }}>
          <Text style={s.bubbleText}>{msg.text}</Text>
          {msg.docTypes.map(dt => (
            <TouchableOpacity key={dt.id} style={[s.cardItem, { backgroundColor: colors.card, borderColor: colors.border }]} onPress={() => {}}>
              <View style={[s.cardIconBox, { backgroundColor: '#f0fdf4' }]}><Ionicons name="create" size={18} color="#16a34a" /></View>
              <View style={{ flex: 1 }}>
                <Text style={[s.cardTitle, { color: colors.textPrimary }]}>{dt.name}</Text>
                <Text style={[s.cardMeta, { color: colors.textMuted }]}>Mã: {dt.code}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
            </TouchableOpacity>
          ))}
        </View>
      );
    }
    if (msg.kind === 'summary-chart') {
      return (
        <View style={{ width: '100%', gap: 12 }}>
          <Text style={s.bubbleText}>{msg.text}</Text>
          {msg.summaryMeta && msg.summaryMeta.length > 0 && (
            <View style={[s.summaryBox, { backgroundColor: isDark ? '#1e293b' : '#f8fafc', borderColor: colors.border }]}>
               {msg.summaryMeta.map((row, i) => (
                 <View key={i} style={[s.summaryRow, { borderBottomColor: colors.borderLight }]}>
                   <Text style={[s.summaryLabel, { color: colors.textSecondary }]}>{row.label}</Text>
                   <Text style={[s.summaryValue, { color: colors.textPrimary }]}>{row.value}</Text>
                 </View>
               ))}
            </View>
          )}
          {msg.summarySections?.map((sec, i) => (
            <View key={i} style={s.summarySec}>
              <Text style={s.summarySecTitle}>{sec.title}</Text>
              {sec.points.map((p, j) => (
                <View key={j} style={s.bulletRow}>
                  <View style={s.bullet} />
                  <Text style={s.bulletText}>{p}</Text>
                </View>
              ))}
            </View>
          ))}
          {msg.chartData && msg.chartData.length > 0 && (
            <View style={[s.chartBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[s.chartTitle, { color: colors.textPrimary }]}>{msg.chartTitle || 'Thống kê'}</Text>
              {msg.chartData.map((p, i) => (
                <View key={i} style={s.barItem}>
                   <Text style={[s.barLabel, { color: colors.textSecondary }]}>{p.label}</Text>
                   <View style={[s.barBg, { backgroundColor: colors.borderLight }]}><View style={[s.barFill, { width: `${Math.min(100, (p.value/100)*100)}%`, backgroundColor: SUMMARY_CHART_COLORS[i % SUMMARY_CHART_COLORS.length] }]} /></View>
                   <Text style={[s.barVal, { color: colors.textMuted }]}>{p.value}%</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      );
    }
    return <Text style={[s.bubbleText, { color: colors.textPrimary }, msg.role === 'user' && { color: '#fff' }]}>{msg.text}</Text>;
  };

  const renderItem = ({ item }: { item: ChatMessage }) => (
    <View style={[s.bubble, item.role === 'user' ? s.userBubble : s.aiBubble]}>
      {item.role === 'assistant' && (
        <View style={s.aiAvatarWrap}>
          <LinearGradient colors={['#4f46e5', '#7c3aed']} style={{ flex: 1, width: '100%', borderRadius: 14, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="sparkles" size={14} color="#fff" />
          </LinearGradient>
        </View>
      )}
      <View style={[s.bubbleContent, item.role === 'user' ? s.userContent : s.aiContent]}>
        <View style={item.role === 'user' ? s.userBubbleInner : [s.aiBubbleInner, { backgroundColor: colors.card }]}>
          {item.role === 'user' ? (
            <LinearGradient colors={[colors.gradientStart, colors.gradientEnd]} style={s.userBubbleGrad}>
              {renderMessageContent(item)}
            </LinearGradient>
          ) : renderMessageContent(item)}
        </View>
        <Text style={[s.bubbleTime, { color: colors.textMuted }]}>{item.time}</Text>
      </View>
      {item.role === 'user' && (
        <View style={s.userAvatarWrap}>
           <View style={[s.userAvatar, { backgroundColor: colors.border }]}>
              <Text style={[s.userAvatarText, { color: colors.textSecondary }]}>{userDisplayName.charAt(0).toUpperCase()}</Text>
           </View>
        </View>
      )}
    </View>
  );

  const SUMMARY_CHART_COLORS = ['#2563eb', '#0284c7', '#0d9488', '#65a30d', '#d97706', '#dc2626', '#7c3aed', '#db2777'];

  const inputBottomPadding = keyboardVisible
    ? Math.max(8, insets.bottom)
    : Math.max(12, insets.bottom) + TAB_DOCK_CLEARANCE;

  return (
    <View style={{ flex: 1 }}>
      <LinearGradient 
        colors={isDark ? ['#020617', '#0f172a', '#1e1b4b'] : ['#f0f9ff', '#e0f2fe', '#dbeafe']} 
        style={s.container}
      >
        <OfflineBanner />
        <View style={[s.headerWrap, { 
          backgroundColor: isDark ? 'rgba(15,23,42,0.8)' : 'rgba(255,255,255,0.8)', 
          borderBottomColor: colors.border,
          paddingTop: (insets.top || 0) + 8 
        }]}>
          <TouchableOpacity onPress={() => toggleHistory(true)} style={s.histBtn}>
            <Ionicons name="chatbubbles-outline" size={24} color={colors.textPrimary} />
          </TouchableOpacity>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ fontSize: 16, fontWeight: '800', color: colors.textPrimary }}>BATECO AI</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
               <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#10b981' }} />
               <Text style={{ fontSize: 11, fontWeight: '600', color: colors.textMuted }}>Sẵn sàng hỗ trợ</Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 4 }}>
             <TouchableOpacity onPress={createNewSession} style={s.histBtn}>
               <Ionicons name="add-circle-outline" size={24} color={colors.primary} />
             </TouchableOpacity>
             <TouchableOpacity onPress={() => navigation.dispatch(DrawerActions.toggleDrawer())} style={s.histBtn}>
               <Ionicons name="menu-outline" size={24} color={colors.textPrimary} />
             </TouchableOpacity>
          </View>
        </View>

        <FlatList
          ref={listRef}
          style={{ flex: 1 }}
          data={messages}
          keyExtractor={(m) => String(m.id)}
          renderItem={renderItem}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          contentContainerStyle={[
            s.list,
            { paddingBottom: keyboardVisible ? 12 : 20 },
          ]}
          ListFooterComponent={loading ? <ActivityIndicator size="small" color={colors.primary} style={{ alignSelf: 'flex-start', marginLeft: 44, marginVertical: 10 }} /> : null}
        />
        
        {!keyboardVisible && messages.length <= 2 && !loading && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.suggestScroll} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 6, gap: 10 }}>
            {['Văn bản nào đang chờ tôi thực hiện?', 'Tra cứu mẫu văn bản quyết định', 'Ký số văn bản là gì?', 'Hướng dẫn sử dụng hệ thống'].map((q, i) => (
              <TouchableOpacity key={i} style={[s.suggestChip, { backgroundColor: colors.card, borderColor: colors.border }]} onPress={() => sendMessage(q)}>
                <Text style={[s.suggestText, { color: colors.textSecondary }]}>{q}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}

        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          enabled={Platform.OS === 'ios'}
          keyboardVerticalOffset={0}
        >
          <View
            style={[
              s.inputBarWrapper,
              {
                paddingBottom: inputBottomPadding,
                ...(Platform.OS === 'android' && keyboardVisible && keyboardHeight > 0
                  ? { marginBottom: Math.max(0, keyboardHeight - insets.bottom) }
                  : null),
              },
            ]}
          >
            <View style={[s.inputBar, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <TextInput
                style={[s.input, { color: colors.textPrimary }]}
                value={input}
                onChangeText={setInput}
                placeholder="Hỏi về văn bản hoặc hệ thống..."
                placeholderTextColor={colors.textMuted}
                multiline
                blurOnSubmit={false}
                enterKeyHint="send"
                returnKeyType="send"
                onSubmitEditing={() => {
                  sendMessage();
                  return false;
                }}
                onKeyPress={(e) => {
                  if (Platform.OS === 'android' && e.nativeEvent.key === 'Enter') {
                    sendMessage();
                    e.preventDefault();
                  }
                }}
                onFocus={() => setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 200)}
              />
              <TouchableOpacity 
                style={[s.sendBtn, !input.trim() && { opacity: 0.5 }]} 
                onPress={() => sendMessage()}
                disabled={loading || !input.trim()}
              >
                <LinearGradient colors={[colors.gradientStart, colors.gradientEnd]} style={s.sendBtnGrad}>
                  <Ionicons name="send" size={18} color="#fff" />
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </LinearGradient>

      {!keyboardVisible && <MainBottomTabs />}

      {/* Drawer overlay lớp trên cùng */}
      <View 
        style={[StyleSheet.absoluteFill, { zIndex: 99999, elevation: 100 }]} 
        pointerEvents={historyOpen ? 'auto' : 'none'}
      >
        {historyOpen && (
          <TouchableOpacity 
            activeOpacity={1} 
            style={[
              s.drawerOverlay,
              { backgroundColor: isDark ? 'rgba(2,6,23,0.46)' : 'rgba(2,6,23,0.16)' },
            ]}
            onPress={() => toggleHistory(false)}
          />
        )}
        <Animated.View 
          style={[s.drawerContent, { width: drawerWidth, transform: [{ translateX: historyAnim }], backgroundColor: colors.card, position: 'absolute', top: 0, bottom: 0, left: 0, zIndex: 10001 }]}
          onStartShouldSetResponder={() => true}
        >
          <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
            <View style={[s.drawerHeader, { borderBottomColor: colors.border }]}>
              <Text style={[s.drawerTitle, { color: colors.textPrimary }]}>Lịch sử hội thoại</Text>
              <TouchableOpacity onPress={() => toggleHistory(false)}><Ionicons name="close" size={24} color={colors.textPrimary} /></TouchableOpacity>
            </View>
            <TouchableOpacity style={[s.drawerNewBtn, { backgroundColor: colors.primary }]} onPress={() => { createNewSession(); toggleHistory(false); }}>
              <Ionicons name="add" size={20} color="#fff" />
              <Text style={s.drawerNewText}>Cuộc trò chuyện mới</Text>
            </TouchableOpacity>
            <FlatList
              data={sessions}
              keyExtractor={s => String(s.id)}
              renderItem={({item}) => (
                <TouchableOpacity 
                  style={[s.drawerItem, item.id === activeSessionId && { backgroundColor: isDark ? 'rgba(59,130,246,0.15)' : colors.primaryBg }]} 
                  onPress={() => { openSession(item.id); toggleHistory(false); }}
                >
                  <Ionicons name="chatbubble-outline" size={18} color={item.id === activeSessionId ? colors.primary : colors.textSecondary} />
                  <View style={{ flex: 1, marginLeft: 10 }}>
                     <Text style={[s.drawerItemTitle, { color: colors.textPrimary }, item.id === activeSessionId && { color: colors.primary }]} numberOfLines={1}>{item.title}</Text>
                     <Text style={[s.drawerItemTime, { color: colors.textMuted }]}>{formatDate(new Date(item.createdAt))}</Text>
                  </View>
                   <TouchableOpacity onPress={() => deleteSession(item.id)} style={{ padding: 4 }}>
                     <Ionicons name="trash-outline" size={18} color="#ef4444" />
                   </TouchableOpacity>
                 </TouchableOpacity>
              )}
              contentContainerStyle={{ padding: 16 }}
            />
          </SafeAreaView>
        </Animated.View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  headerWrap: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    paddingHorizontal: Spacing.lg, 
    paddingVertical: 10, 
    borderBottomWidth: 1,
  },
  histBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  list: { paddingHorizontal: 16, paddingTop: 16 },
  bubble: { flexDirection: 'row', marginBottom: 20, alignItems: 'flex-end', maxWidth: '100%' },
  userBubble: { alignSelf: 'flex-end', justifyContent: 'flex-end' },
  aiBubble: { alignSelf: 'flex-start' },
  aiAvatarWrap: { width: 30, height: 30, borderRadius: 15, marginRight: 8, marginBottom: 12, overflow: 'hidden', elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 2 },
  bubbleContent: { maxWidth: '82%' },
  userContent: { alignItems: 'flex-end' },
  aiContent: { alignItems: 'flex-start' },
  userBubbleInner: { borderRadius: 20, borderBottomRightRadius: 4, overflow: 'hidden', elevation: 4, shadowColor: '#4338ca', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.25, shadowRadius: 8 },
  userBubbleGrad: { paddingHorizontal: 16, paddingVertical: 12 },
  aiBubbleInner: { paddingHorizontal: 16, paddingVertical: 12, borderRadius: 20, borderBottomLeftRadius: 4, elevation: 4, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 6 },
  bubbleText: { fontSize: 15, lineHeight: 22 },
  bubbleTime: { fontSize: 10, marginTop: 4, marginHorizontal: 4, fontWeight: '600' },
  userAvatarWrap: { marginLeft: 8, marginBottom: 12 },
  userAvatar: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 2 },
  userAvatarText: { fontSize: 12, fontWeight: '800' },
  
  cardItem: { borderRadius: 16, padding: 12, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10, elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 4 },
  cardIconBox: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: 14, fontWeight: '800' },
  cardMeta: { fontSize: 12, marginTop: 2 },
  smBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.full },
  smBtnText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  
  summaryBox: { borderRadius: 16, borderWidth: 1, overflow: 'hidden', marginTop: 12 },
  summaryRow: { flexDirection: 'row', borderBottomWidth: 1, padding: 10 },
  summaryLabel: { width: 100, fontSize: 12, fontWeight: '800' },
  summaryValue: { flex: 1, fontSize: 12 },
  summarySec: { marginTop: 12 },
  summarySecTitle: { fontSize: 14, fontWeight: '900', color: '#4338ca', marginBottom: 8 },
  bulletRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 6 },
  bullet: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#4338ca', marginTop: 7 },
  bulletText: { flex: 1, fontSize: 13, lineHeight: 20 },
  
  chartBox: { borderRadius: 16, padding: 16, borderWidth: 1, marginTop: 14 },
  chartTitle: { fontSize: 14, fontWeight: '900', textAlign: 'center', marginBottom: 16 },
  barItem: { marginBottom: 12 },
  barLabel: { fontSize: 12, marginBottom: 6, fontWeight: '700' },
  barBg: { height: 10, borderRadius: 5, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 5 },
  barVal: { fontSize: 11, alignSelf: 'flex-end', marginTop: 2, fontWeight: '800' },

  suggestScroll: { maxHeight: 56, marginVertical: 8 },
  suggestChip: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 24, borderWidth: 1, elevation: 2, shadowColor: '#000', shadowOffset: { width:0, height:2 }, shadowOpacity:0.06, shadowRadius:3 },
  suggestText: { fontSize: 13, fontWeight: '700' },

  inputBarWrapper: { paddingHorizontal: 16, paddingTop: 8 },
  inputBar: { flexDirection: 'row', alignItems: 'center', borderRadius: 30, paddingLeft: 20, paddingRight: 8, paddingVertical: 8, borderWidth: 1, elevation: 6, shadowColor: '#000', shadowOffset: { width:0, height:4 }, shadowOpacity:0.12, shadowRadius:10 },
  input: { flex: 1, fontSize: 15, maxHeight: 120, paddingVertical: 10 },
  sendBtn: { width: 44, height: 44, borderRadius: 22, overflow: 'hidden' },
  sendBtnGrad: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  drawerOverlay: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, zIndex: 9999 },
  drawerContent: { flex: 1, elevation: 24, shadowColor: '#000', shadowOffset: { width:10, height:0 }, shadowOpacity:0.3, shadowRadius:15 },
  drawerHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 24, borderBottomWidth: 1 },
  drawerTitle: { fontSize: 18, fontWeight: '900' },
  drawerNewBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, margin: 16, padding: 14, borderRadius: 16 },
  drawerNewText: { color: '#fff', fontSize: 15, fontWeight: '800' },
  drawerItem: { flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 16, marginBottom: 6, marginHorizontal: 8 },
  drawerItemTitle: { fontSize: 14, fontWeight: '700' },
  drawerItemTime: { fontSize: 11, marginTop: 4, fontWeight: '600' },
});

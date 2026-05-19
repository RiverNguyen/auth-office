import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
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
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { openDocumentDetail } from '../../../src/utils/documentNavigation';
import * as DocumentPicker from 'expo-document-picker';
import { useAuth } from '../../../src/state/AuthContext';
import documentService, { CreateDocumentPayload, Document } from '../../../src/services/documentService';
import documentTypeService, { DocumentType } from '../../../src/services/documentTypeService';
import workflowService, { Workflow } from '../../../src/services/workflowService';
import { Colors, Radius, Spacing } from '../../../src/theme';
import OfflineBanner from '../../../src/components/OfflineBanner';
import SkeletonBlock from '../../../src/components/SkeletonBlock';
import { hapticError, hapticSuccess } from '../../../src/utils/feedback';

type Urgency = 'thuong' | 'khan' | 'hoa_toc';

const URGENCY_OPTIONS: { value: Urgency; label: string; color: string }[] = [
  { value: 'thuong', label: 'Thường', color: '#64748b' },
  { value: 'khan', label: 'Khẩn', color: '#f59e0b' },
  { value: 'hoa_toc', label: 'Hỏa tốc', color: '#ef4444' },
];

export default function DocumentCreateScreen() {
  const router = useRouter();
  const { user, hasPermission } = useAuth();
  const { editId } = useLocalSearchParams<{ editId?: string }>();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width - Spacing.lg * 2, 980);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [title, setTitle] = useState('');
  const [urgency, setUrgency] = useState<Urgency>('thuong');
  const [content, setContent] = useState('');
  const [contractValue, setContractValue] = useState('');

  const [docTypes, setDocTypes] = useState<DocumentType[]>([]);
  const [selectedDocType, setSelectedDocType] = useState<number | null>(null);
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [selectedWorkflow, setSelectedWorkflow] = useState<number | null>(null);

  const [files, setFiles] = useState<{ uri: string; name: string; type: string }[]>([]);
  const [existingDoc, setExistingDoc] = useState<Document | null>(null);
  const [hasDirty, setHasDirty] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [dtRes, wfRes] = await Promise.all([
          documentTypeService.getDocTypes({ limit: 100 }),
          workflowService.getWorkflows({ limit: 100 }),
        ]);

        const dtList = Array.isArray(dtRes?.data) ? dtRes.data :
          Array.isArray(dtRes) ? dtRes : [];
        setDocTypes(dtList.filter((d: DocumentType) => d.status === 'active'));

        const wfList = wfRes?.data ?? [];
        setWorkflows(wfList.filter((w: Workflow) => w.status === 'active'));

        if (editId) {
          const docRes = await documentService.getDocumentById(Number(editId));
          const doc = docRes?.data ?? docRes;
          if (doc) {
            setExistingDoc(doc);
            setTitle(doc.title ?? '');
            setUrgency(doc.urgency ?? 'thuong');
            setContent(doc.content ?? '');
            setSelectedDocType(doc.documentTypeId);
            setSelectedWorkflow(doc.workflowId);
            setContractValue(doc.contractValue ? String(doc.contractValue) : '');
          }
        }
      } catch {
        Alert.alert('Lỗi', 'Không thể tải dữ liệu');
      } finally {
        setLoading(false);
      }
    })();
  }, [editId]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!hasDirty || submitting) return false;
      Alert.alert('Thoát màn soạn thảo?', 'Bạn có thay đổi chưa lưu.', [
        { text: 'Ở lại', style: 'cancel' },
        { text: 'Thoát', style: 'destructive', onPress: () => router.back() },
      ]);
      return true;
    });
    return () => sub.remove();
  }, [hasDirty, submitting, router]);

  const pickFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (!result.canceled && result.assets?.length) {
        const newFiles = result.assets.map((a) => ({
          uri: a.uri,
          name: a.name ?? 'document.pdf',
          type: a.mimeType ?? 'application/pdf',
        }));
        setFiles((prev) => [...prev, ...newFiles]);
      }
    } catch {
      Alert.alert('Lỗi', 'Không thể chọn tệp');
    }
  };

  const removeFile = (idx: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveDraft = async () => {
    if (!title.trim()) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập tiêu đề văn bản');
      return;
    }
    if (!selectedDocType) {
      Alert.alert('Thiếu thông tin', 'Vui lòng chọn loại văn bản');
      return;
    }
    if (!selectedWorkflow) {
      Alert.alert('Thiếu thông tin', 'Vui lòng chọn luồng ký');
      return;
    }

    const payload: CreateDocumentPayload = {
      title: title.trim(),
      documentTypeId: selectedDocType,
      workflowId: selectedWorkflow,
      urgency,
      content: content.trim() || undefined,
      contractValue: contractValue ? Number(contractValue) : undefined,
    };

    try {
      setSubmitting(true);
      let docId: number;
      if (existingDoc) {
        await documentService.updateDraft(existingDoc.id, payload);
        docId = existingDoc.id;
      } else {
        const res = await documentService.createDraft(payload);
        docId = res?.data?.id ?? res?.id;
      }

      if (files.length > 0 && docId) {
        await documentService.uploadAttachments(docId, files);
      }

      await hapticSuccess();
      Alert.alert('Thành công', 'Đã lưu bản nháp');
      openDocumentDetail(docId, 'documents');
    } catch (e: any) {
      await hapticError();
      Alert.alert('Lỗi', e?.message ?? 'Không thể lưu văn bản');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveAndSubmit = async () => {
    if (!title.trim()) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập tiêu đề văn bản');
      return;
    }
    if (!selectedDocType) {
      Alert.alert('Thiếu thông tin', 'Vui lòng chọn loại văn bản');
      return;
    }
    if (!selectedWorkflow) {
      Alert.alert('Thiếu thông tin', 'Vui lòng chọn luồng ký');
      return;
    }

    const payload: CreateDocumentPayload = {
      title: title.trim(),
      documentTypeId: selectedDocType,
      workflowId: selectedWorkflow,
      urgency,
      content: content.trim() || undefined,
      contractValue: contractValue ? Number(contractValue) : undefined,
    };

    try {
      setSubmitting(true);
      let docId: number;
      if (existingDoc) {
        await documentService.updateDraft(existingDoc.id, payload);
        docId = existingDoc.id;
      } else {
        const res = await documentService.createDraft(payload);
        docId = res?.data?.id ?? res?.id;
      }

      if (files.length > 0 && docId) {
        await documentService.uploadAttachments(docId, files);
      }

      await documentService.submitDoc(docId);
      await hapticSuccess();
      Alert.alert('Thành công', 'Văn bản đã được trình ký');
      openDocumentDetail(docId, 'documents');
    } catch (e: any) {
      await hapticError();
      Alert.alert('Lỗi', e?.message ?? 'Không thể trình ký văn bản');
    } finally {
      setSubmitting(false);
    }
  };

  if (!hasPermission('DOC_CREATE')) {
    return (
      <View style={s.loadingWrap}>
        <Ionicons name="lock-closed" size={48} color={Colors.textMuted} />
        <Text style={{ color: Colors.textSecondary, marginTop: 8 }}>
          Bạn không có quyền tạo văn bản
        </Text>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={[s.loadingWrap, { padding: Spacing.lg, gap: 12 }]}>
        <SkeletonBlock height={120} />
        <SkeletonBlock height={180} />
        <SkeletonBlock height={120} />
      </View>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1 }} edges={['left', 'right']}>
      <StatusBar style="light" />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
      <ScrollView
        style={s.container}
        contentContainerStyle={[s.content, { alignItems: 'center' }]}
        keyboardShouldPersistTaps="handled"
      >
        <OfflineBanner />
        <View style={{ width: contentWidth }}>
        {/* Title */}
        <View style={s.section}>
          <View style={s.sectionHeader}>
            <View style={[s.sectionAccent, { backgroundColor: Colors.primary }]} />
            <Ionicons name="document-text" size={18} color={Colors.primary} />
            <Text style={s.sectionTitle}>Thông tin văn bản</Text>
          </View>

          <Text style={s.label}>Tiêu đề *</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            onChange={() => setHasDirty(true)}
            placeholder="Nhập tiêu đề văn bản..."
            placeholderTextColor={Colors.textMuted}
            style={s.input}
            multiline
          />

          <Text style={s.label}>Mức độ khẩn</Text>
          <View style={s.optionRow}>
            {URGENCY_OPTIONS.map((opt) => {
              const active = urgency === opt.value;
              return (
                <TouchableOpacity
                  key={opt.value}
                  onPress={() => setUrgency(opt.value)}
                  style={[
                    s.optionPill,
                    active && { backgroundColor: opt.color + '20', borderColor: opt.color },
                  ]}
                >
                  <View
                    style={[
                      s.radio,
                      active && { borderColor: opt.color, backgroundColor: opt.color },
                    ]}
                  >
                    {active && <View style={s.radioInner} />}
                  </View>
                  <Text style={[s.optionLabel, active && { color: opt.color, fontWeight: '700' }]}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={s.label}>Giá trị hợp đồng (VNĐ)</Text>
          <TextInput
            value={contractValue}
            onChangeText={setContractValue}
            onChange={() => setHasDirty(true)}
            placeholder="0"
            placeholderTextColor={Colors.textMuted}
            keyboardType="numeric"
            style={s.input}
          />
        </View>

        {/* Document type */}
        <View style={s.section}>
          <View style={s.sectionHeader}>
            <View style={[s.sectionAccent, { backgroundColor: Colors.info }]} />
            <Ionicons name="folder-open" size={18} color={Colors.info} />
            <Text style={s.sectionTitle}>Loại văn bản *</Text>
          </View>
          <View style={s.chipGrid}>
            {docTypes.map((dt) => {
              const active = selectedDocType === dt.id;
              return (
                <TouchableOpacity
                  key={dt.id}
                  onPress={() => setSelectedDocType(dt.id)}
                  style={[s.chip, active && s.chipActive]}
                >
                  <Text style={[s.chipText, active && s.chipTextActive]}>{dt.name}</Text>
                </TouchableOpacity>
              );
            })}
            {docTypes.length === 0 && (
              <Text style={{ color: Colors.textMuted, fontSize: 13 }}>Không có loại văn bản</Text>
            )}
          </View>
        </View>

        {/* Workflow */}
        <View style={s.section}>
          <View style={s.sectionHeader}>
            <View style={[s.sectionAccent, { backgroundColor: Colors.violet }]} />
            <Ionicons name="git-branch" size={18} color={Colors.violet} />
            <Text style={s.sectionTitle}>Luồng ký *</Text>
          </View>
          {workflows.map((wf) => {
            const active = selectedWorkflow === wf.id;
            return (
              <TouchableOpacity
                key={wf.id}
                onPress={() => setSelectedWorkflow(wf.id)}
                style={[s.wfCard, active && s.wfCardActive]}
              >
                <View style={s.wfHeader}>
                  <View style={[s.radio, active && { borderColor: Colors.primary, backgroundColor: Colors.primary }]}>
                    {active && <View style={s.radioInner} />}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[s.wfName, active && { color: Colors.primary }]}>{wf.name}</Text>
                    {wf.description && (
                      <Text style={s.wfDesc} numberOfLines={1}>{wf.description}</Text>
                    )}
                  </View>
                </View>
                {active && wf.WorkflowSteps?.length > 0 && (
                  <View style={s.wfSteps}>
                    {wf.WorkflowSteps
                      .sort((a, b) => a.stepOrder - b.stepOrder)
                      .map((step, idx) => (
                        <View key={step.id} style={s.wfStepRow}>
                          <View style={s.wfStepDot} />
                          <Text style={s.wfStepText}>
                            {idx + 1}. {step.stepName}
                          </Text>
                        </View>
                      ))}
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
          {workflows.length === 0 && (
            <Text style={{ color: Colors.textMuted, fontSize: 13 }}>Không có luồng ký</Text>
          )}
        </View>

        {/* File upload */}
        <View style={s.section}>
          <View style={s.sectionHeader}>
            <View style={[s.sectionAccent, { backgroundColor: Colors.warning }]} />
            <Ionicons name="cloud-upload" size={18} color={Colors.warning} />
            <Text style={s.sectionTitle}>Tệp đính kèm (PDF)</Text>
          </View>
          <TouchableOpacity style={s.uploadBtn} onPress={pickFile}>
            <Ionicons name="add-circle-outline" size={22} color={Colors.primary} />
            <Text style={s.uploadBtnText}>Chọn tệp PDF</Text>
          </TouchableOpacity>
          {files.map((f, idx) => (
            <View key={idx} style={s.fileRow}>
              <Ionicons name="document" size={18} color={Colors.primary} />
              <Text style={s.fileName} numberOfLines={1}>{f.name}</Text>
              <TouchableOpacity onPress={() => removeFile(idx)}>
                <Ionicons name="close-circle" size={20} color={Colors.error} />
              </TouchableOpacity>
            </View>
          ))}
        </View>

        {/* Content */}
        <View style={s.section}>
          <View style={s.sectionHeader}>
            <View style={[s.sectionAccent, { backgroundColor: Colors.cyan }]} />
            <Ionicons name="reader" size={18} color={Colors.cyan} />
            <Text style={s.sectionTitle}>Nội dung bổ sung</Text>
          </View>
          <TextInput
            value={content}
            onChangeText={setContent}
            onChange={() => setHasDirty(true)}
            placeholder="Nhập nội dung..."
            placeholderTextColor={Colors.textMuted}
            multiline
            numberOfLines={5}
            style={[s.input, { minHeight: 100, textAlignVertical: 'top' }]}
          />
        </View>

        {/* Action buttons */}
        <View style={s.btnRow}>
          <TouchableOpacity
            style={[s.saveBtn, submitting && { opacity: 0.5 }]}
            onPress={handleSaveDraft}
            disabled={submitting}
          >
            {submitting ? (
              <ActivityIndicator color={Colors.primary} />
            ) : (
              <>
                <Ionicons name="save-outline" size={18} color={Colors.primary} />
                <Text style={s.saveBtnText}>Lưu nháp</Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleSaveAndSubmit}
            disabled={submitting}
            activeOpacity={0.8}
            style={{ flex: 1 }}
          >
            <LinearGradient
              colors={[Colors.gradientStart, Colors.gradientEnd]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={s.submitBtn}
            >
              {submitting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <>
                  <Ionicons name="send" size={18} color="#fff" />
                  <Text style={s.submitBtnText}>Trình ký</Text>
                </>
              )}
            </LinearGradient>
          </TouchableOpacity>
        </View>
        </View>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: Spacing.lg, paddingBottom: 60 },
  loadingWrap: { flex: 1, justifyContent: 'center', alignItems: 'center' },

  section: {
    backgroundColor: '#fff',
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: Spacing.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: Spacing.md,
  },
  sectionAccent: { width: 3, height: 20, borderRadius: 2 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: Colors.textPrimary },

  label: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textSecondary,
    marginBottom: 6,
    marginTop: 12,
  },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: 12,
    fontSize: 14,
    color: Colors.textPrimary,
    backgroundColor: Colors.borderLight,
  },

  optionRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  optionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: Radius.full,
    borderWidth: 1.5,
    borderColor: Colors.border,
    backgroundColor: '#fff',
  },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: Colors.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  radioInner: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#fff' },
  optionLabel: { fontSize: 13, color: Colors.textSecondary },

  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.full,
    borderWidth: 1.5,
    borderColor: Colors.border,
    backgroundColor: '#fff',
  },
  chipActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryBg,
  },
  chipText: { fontSize: 13, color: Colors.textSecondary },
  chipTextActive: { color: Colors.primary, fontWeight: '700' },

  wfCard: {
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: 8,
    backgroundColor: '#fff',
  },
  wfCardActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryBg,
  },
  wfHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  wfName: { fontSize: 14, fontWeight: '600', color: Colors.textPrimary },
  wfDesc: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  wfSteps: { marginTop: 10, paddingLeft: 28 },
  wfStepRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 3 },
  wfStepDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.primary },
  wfStepText: { fontSize: 12, color: Colors.textSecondary },

  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    borderStyle: 'dashed',
    borderRadius: Radius.md,
    backgroundColor: Colors.primaryBg,
  },
  uploadBtnText: { color: Colors.primary, fontWeight: '600', fontSize: 14 },
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
  },
  fileName: { flex: 1, fontSize: 13, color: Colors.textPrimary },

  btnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  saveBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 14,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    backgroundColor: '#fff',
  },
  saveBtnText: { color: Colors.primary, fontWeight: '700', fontSize: 15 },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 14,
    borderRadius: Radius.md,
  },
  submitBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});

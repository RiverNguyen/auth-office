import React, { useState, useEffect, useRef } from 'react';
import {
  Modal, View, Text, TouchableOpacity, StyleSheet, ActivityIndicator,
  ScrollView, Alert, Image, Dimensions, Platform, SafeAreaView
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ViewShot from 'react-native-view-shot';
import * as ImagePicker from 'expo-image-picker';
import Slider from '@react-native-community/slider';
import Svg, { Path } from 'react-native-svg';
import { PanResponder } from 'react-native';
import { useTheme } from '../state/ThemeContext';
import { LightColors, DarkColors } from '../theme';

interface MisaSignatureCreatorModalProps {
  visible: boolean;
  onCancel: () => void;
  onSave: (file: { uri: string; name: string; type: string }, name: string, certId?: string) => Promise<void>;
  userFullName: string;
  misaCerts: any[];
  initialStep?: 1 | 2;
  initialImageBase64?: string;
}

import { formatMisaCertExpiry } from '../utils/misaCertificate';

// Checkbox Component
// ... (I will need to be careful with imports. Let's just do it directly in useEffect if possible, or add import at the top.)
const Checkbox = ({ label, checked, onChange, colors }: any) => (
  <TouchableOpacity style={styles.checkboxRow} onPress={() => onChange(!checked)}>
    <View style={[styles.checkbox, { borderColor: checked ? colors.primary : colors.border, backgroundColor: checked ? colors.primary : 'transparent' }]}>
      {checked && <Ionicons name="checkmark" size={16} color="#fff" />}
    </View>
    <Text style={[styles.checkboxLabel, { color: colors.textPrimary }]}>{label}</Text>
  </TouchableOpacity>
);

// Toggle Group Component
const ToggleGroup = ({ options, value, onChange, colors }: any) => (
  <View style={[styles.toggleGroup, { backgroundColor: colors.card, borderColor: colors.border }]}>
    {options.map((opt: any) => {
      const isActive = value === opt.value;
      return (
        <TouchableOpacity
          key={opt.value}
          style={[styles.toggleBtn, isActive && { backgroundColor: colors.primary }]}
          onPress={() => onChange(opt.value)}
        >
          <Text style={[styles.toggleText, isActive && { color: '#fff' }, !isActive && { color: colors.textSecondary }]}>
            {opt.label}
          </Text>
        </TouchableOpacity>
      );
    })}
  </View>
);

// Simple SVG Drawing Board
const DrawingBoard = ({ onPathsChange, onClearRef }: any) => {
  const [paths, setPaths] = useState<string[]>([]);
  const [currentPath, setCurrentPath] = useState<string>('');
  
  useEffect(() => {
    if (onClearRef) onClearRef.current = () => setPaths([]);
  }, [onClearRef]);
  
  useEffect(() => {
    onPathsChange(paths);
  }, [paths]);

  const panResponder = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (evt) => {
      const { locationX, locationY } = evt.nativeEvent;
      setCurrentPath(`M${locationX},${locationY}`);
    },
    onPanResponderMove: (evt) => {
      const { locationX, locationY } = evt.nativeEvent;
      setCurrentPath((prev) => `${prev} L${locationX},${locationY}`);
    },
    onPanResponderRelease: () => {
      setPaths((prev) => [...prev, currentPath]);
      setCurrentPath('');
    },
  });

  return (
    <View style={styles.drawArea} {...panResponder.panHandlers}>
      <Svg width="100%" height="100%" pointerEvents="none">
        {paths.map((p, i) => (
          <Path key={i} d={p} stroke="#1e1e1e" strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        ))}
        {currentPath ? (
          <Path d={currentPath} stroke="#1e1e1e" strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        ) : null}
      </Svg>
      {paths.length === 0 && !currentPath && (
        <Text style={styles.drawPlaceholder} pointerEvents="none">Ký vào đây</Text>
      )}
    </View>
  );
};

export default function MisaSignatureCreatorModal({
  visible,
  onCancel,
  onSave,
  misaCerts,
  userFullName = '',
  initialStep = 1,
  initialImageBase64,
}: MisaSignatureCreatorModalProps) {
  const { isDark } = useTheme();
  const colors = isDark ? DarkColors : LightColors;
  const viewShotRef = useRef<any>(null);
  const clearDrawRef = useRef<(() => void) | null>(null);

  const [step, setStep] = useState<1 | 2>(initialStep);
  const [saving, setSaving] = useState(false);

  // Step 1 States
  const [baseTab, setBaseTab] = useState<'draw' | 'type' | 'upload'>(initialImageBase64 ? 'upload' : 'draw');
  const [drawPaths, setDrawPaths] = useState<string[]>([]);
  const [typeFontSize, setTypeFontSize] = useState(36);
  const [uploadedImage, setUploadedImage] = useState<string | null>(initialImageBase64 ? `data:image/png;base64,${initialImageBase64}` : null);

  // Cert selection
  const [selectedCertId, setSelectedCertId] = useState<string>('default');
  const [typedText, setTypedText] = useState(userFullName);
  const [certText, setCertText] = useState(`CN=${userFullName}`);

  // Step 2 States
  const [layout, setLayout] = useState<'horizontal' | 'vertical'>('horizontal');
  const [imageSize, setImageSize] = useState<'small' | 'medium' | 'large'>('large');
  const [fontSize, setFontSize] = useState(13);
  
  const [showLabel, setShowLabel] = useState(!initialImageBase64);
  const [showOwner, setShowOwner] = useState(!initialImageBase64);
  const [showCertDetails, setShowCertDetails] = useState(false);
  const [watermarkMode, setWatermarkMode] = useState<'misa' | 'tick' | 'none'>(initialImageBase64 ? 'none' : 'misa');
  const [showTime, setShowTime] = useState(!initialImageBase64);

  // Reset to initial values when opened
  useEffect(() => {
    if (visible) {
      setStep(initialStep);
      if (initialImageBase64) {
        setUploadedImage(`data:image/png;base64,${initialImageBase64}`);
        setBaseTab('upload');
        setShowLabel(false);
        setShowOwner(false);
        setShowTime(false);
        setWatermarkMode('none');
      } else {
        setUploadedImage(null);
        setBaseTab('draw');
        setDrawPaths([]);
        setShowLabel(true);
        setShowOwner(true);
        setShowTime(true);
        setWatermarkMode('misa');
      }
    }
  }, [visible, initialStep, initialImageBase64]);

  useEffect(() => {
    if (visible && misaCerts.length > 0) {
      const cert = misaCerts[0];
      const key = cert.keyAlias ?? cert.certAlias ?? cert.serialNumber ?? cert.id;
      setSelectedCertId(String(key));
      const subject = cert.certName ?? cert.subjectName ?? cert.subjectDN ?? userFullName;
      setTypedText(subject);
      const serial = cert.serialNumber ?? cert.certSerial ?? '';
      const taxCode = cert.taxCode || '';
      const validTo = formatMisaCertExpiry(cert.validTo) || '';
      let text = `CN=${subject}`;
      if (serial) text += `, S/N=${serial}`;
      if (taxCode) text += `, MST=${taxCode}`;
      if (validTo) text += `, HSD=${validTo}`;
      setCertText(text);
    }
  }, [visible, misaCerts]);

  const handlePickImage = async (useCamera: boolean) => {
    let result;
    if (useCamera) {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Lỗi', 'Cần quyền truy cập camera');
        return;
      }
      result = await ImagePicker.launchCameraAsync({ quality: 1 });
    } else {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Lỗi', 'Cần quyền truy cập thư viện ảnh');
        return;
      }
      result = await ImagePicker.launchImageLibraryAsync({ quality: 1 });
    }

    if (!result.canceled && result.assets[0]) {
      setUploadedImage(result.assets[0].uri);
    }
  };

  const handleSave = async () => {
    try {
      setSaving(true);
      const uri = await viewShotRef.current.capture();
      const certId = selectedCertId !== 'default' ? selectedCertId : undefined;
      await onSave({ uri, name: 'misa_signature.png', type: 'image/png' }, 'Chữ ký MISA eSign', certId);
    } catch (e) {
      Alert.alert('Lỗi', 'Không thể tạo ảnh chữ ký');
    } finally {
      setSaving(false);
    }
  };

  // Render Base Signature (used in both steps)
  const renderBaseSignature = (scale: number = 1) => {
    if (baseTab === 'draw') {
      return (
        <View style={{ width: 340 * scale * 0.55, height: 200 * scale * 0.55 }}>
          <Svg width="100%" height="100%" viewBox="0 0 340 200">
            {drawPaths.map((p, i) => (
              <Path key={i} d={p} stroke="#1e1e1e" strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" />
            ))}
          </Svg>
        </View>
      );
    }
    if (baseTab === 'type') {
      return (
        <Text style={{ fontSize: typeFontSize * scale, fontWeight: '700', color: '#0f172a', fontStyle: 'italic', textAlign: 'center' }}>
          {typedText}
        </Text>
      );
    }
    if (baseTab === 'upload' && uploadedImage) {
      return (
        <Image source={{ uri: uploadedImage }} style={{ width: 220 * scale, height: 100 * scale, resizeMode: 'contain' }} />
      );
    }
    return <Text style={{ color: colors.textSecondary }}>Chưa có chữ ký</Text>;
  };

  const currentTime = new Date().toLocaleString('vi-VN');

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onCancel}>
      <SafeAreaView style={[styles.container, { backgroundColor: colors.bg, paddingTop: Platform.OS === 'android' ? 15 : 0 }]}>
        <View style={[styles.header, { borderBottomColor: colors.border }]}>
          <TouchableOpacity onPress={onCancel} style={{ padding: 8 }}>
            <Ionicons name="close" size={24} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>
            {step === 1 ? '' : 'Thiết lập chữ ký'}
          </Text>
          {step === 2 ? (
            <TouchableOpacity onPress={() => setStep(1)} style={{ padding: 8 }}>
              <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 15 }}>Sửa</Text>
            </TouchableOpacity>
          ) : (
            <View style={{ width: 40 }} />
          )}
        </View>

        {step === 1 ? (
          <View style={styles.content}>
            {/* Tabs Step 1 */}
            <View style={styles.topTabs}>
              <TouchableOpacity style={[styles.topTab, baseTab === 'draw' && { backgroundColor: colors.primary }]} onPress={() => setBaseTab('draw')}>
                <Text style={[styles.topTabText, baseTab === 'draw' ? { color: '#fff' } : { color: colors.textPrimary }]}>Vẽ</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.topTab, baseTab === 'type' && { backgroundColor: colors.primary }]} onPress={() => setBaseTab('type')}>
                <Text style={[styles.topTabText, baseTab === 'type' ? { color: '#fff' } : { color: colors.textPrimary }]}>Tên chứng thư</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.topTab, baseTab === 'upload' && { backgroundColor: colors.primary }]} onPress={() => setBaseTab('upload')}>
                <Text style={[styles.topTabText, baseTab === 'upload' ? { color: '#fff' } : { color: colors.textPrimary }]}>Chụp ảnh</Text>
              </TouchableOpacity>
            </View>

            {/* Tab Contents */}
            <View style={[styles.tabContentContainer, { borderColor: colors.borderLight || '#e2e8f0', borderWidth: 1, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }]}>
              {baseTab === 'draw' && (
                <View style={{ width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' }}>
                  {drawPaths.length === 0 && (
                     <Text style={{ position: 'absolute', color: '#cbd5e1', fontSize: 16 }}>Ký vào đây</Text>
                  )}
                  <DrawingBoard onPathsChange={setDrawPaths} onClearRef={clearDrawRef} />
                  <TouchableOpacity style={styles.clearBtn} onPress={() => clearDrawRef.current?.()}>
                    <Ionicons name="trash-outline" size={20} color="#64748b" />
                  </TouchableOpacity>
                </View>
              )}
              {baseTab === 'type' && (
                <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', width: '100%' }}>
                  <Text style={{ fontSize: typeFontSize, fontWeight: 'bold', color: '#0f172a' }}>{typedText}</Text>
                  <Text style={{ color: '#64748b', marginTop: 20 }}>Chữ ký được lấy theo tên chứng thư</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 30, width: '80%' }}>
                    <Text style={{ color: '#64748b', fontSize: 12 }}>A</Text>
                    <Slider
                      style={{ flex: 1, marginHorizontal: 10 }}
                      minimumValue={20} maximumValue={60}
                      value={typeFontSize}
                      onValueChange={setTypeFontSize}
                      minimumTrackTintColor={colors.primary}
                    />
                    <Text style={{ color: '#64748b', fontSize: 18 }}>A</Text>
                  </View>
                </View>
              )}
              {baseTab === 'upload' && (
                <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', width: '100%' }}>
                  {uploadedImage ? (
                    <View style={{ width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' }}>
                      <Image source={{ uri: uploadedImage }} style={{ width: '90%', height: '70%', resizeMode: 'contain' }} />
                      <TouchableOpacity style={styles.clearBtn} onPress={() => setUploadedImage(null)}>
                        <Ionicons name="trash-outline" size={20} color="#64748b" />
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <View style={{ flexDirection: 'row', gap: 16 }}>
                      <TouchableOpacity style={styles.uploadBtn} onPress={() => handlePickImage(true)}>
                        <Ionicons name="camera-outline" size={20} color="#0f172a" />
                        <Text style={styles.uploadBtnText}>Chụp ảnh</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.uploadBtn} onPress={() => handlePickImage(false)}>
                        <Ionicons name="cloud-upload-outline" size={20} color="#0f172a" />
                        <Text style={styles.uploadBtnText}>Tải lên</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              )}
            </View>

            <TouchableOpacity style={[styles.nextBtn, { backgroundColor: colors.primary }]} onPress={() => setStep(2)}>
              <Text style={styles.nextBtnText}>Tiếp theo</Text>
            </TouchableOpacity>
          </View>

        ) : (
          <ScrollView contentContainerStyle={styles.content}>
            {/* ViewShot Area for Final Export */}
            <View style={[styles.previewWrapper, { borderColor: colors.border }]}>
              <ViewShot ref={viewShotRef} options={{ format: 'png', quality: 1 }} style={{ backgroundColor: '#fff' }}>
                <View style={[styles.shotContainer, layout === 'vertical' && { flexDirection: 'column', alignItems: 'center', paddingVertical: 10 }]}>
                  
                  {/* Watermark Background (Optional: can add absolute positioned images for tick/misa if needed as watermark) */}

                  <View style={[styles.shotBaseSignature, layout === 'vertical' && { flex: undefined, marginBottom: 0 }]}>
                    {renderBaseSignature(imageSize === 'large' ? 1.2 : imageSize === 'medium' ? 1 : 0.8)}
                  </View>

                  <View style={layout === 'horizontal' ? styles.shotDivider : styles.shotDividerVertical} />

                  <View style={[styles.shotTextContainer, layout === 'vertical' && { alignItems: 'center', flex: undefined }]}>
                    {watermarkMode === 'misa' && (
                      <Image source={require('../../assets/logo.png')} style={{ position: 'absolute', opacity: 0.15, width: 80, height: 80, top: '50%', left: '50%', transform: [{ translateX: -40 }, { translateY: -40 }] }} resizeMode="contain" />
                    )}
                    {watermarkMode === 'tick' && (
                      <Image source={require('../../assets/green_tick.png')} style={{ position: 'absolute', opacity: 0.15, width: 80, height: 80, top: '50%', left: '50%', transform: [{ translateX: -40 }, { translateY: -40 }] }} resizeMode="contain" />
                    )}
                    
                    {(showLabel || showOwner) && (
                      <Text style={{ fontSize: fontSize, fontWeight: '600', color: '#334155', marginBottom: 4 }}>
                        {showLabel ? 'Ký số bởi: ' : ''}{showOwner ? typedText : ''}
                      </Text>
                    )}
                    {showTime && (
                      <Text style={{ fontSize: fontSize - 1, color: '#334155', marginBottom: 4 }}>
                        Thời gian: {currentTime}
                      </Text>
                    )}
                    {showCertDetails && (
                      <Text style={{ fontSize: fontSize - 1, color: '#64748B', maxWidth: layout === 'horizontal' ? 200 : '100%', textAlign: layout === 'vertical' ? 'center' : 'left' }}>
                        {certText}
                      </Text>
                    )}
                  </View>

                </View>
              </ViewShot>
            </View>

            {/* Configuration Options */}
            <View style={styles.configSection}>
              <View style={styles.configRow}>
                <Text style={[styles.configLabel, { color: colors.textPrimary }]}>Bố cục</Text>
                <ToggleGroup
                  options={[{ label: 'Ngang', value: 'horizontal' }, { label: 'Dọc', value: 'vertical' }]}
                  value={layout} onChange={setLayout} colors={colors}
                />
              </View>

              <View style={styles.configRow}>
                <Text style={[styles.configLabel, { color: colors.textPrimary }]}>Hình ảnh</Text>
                <ToggleGroup
                  options={[{ label: 'Nhỏ', value: 'small' }, { label: 'Vừa', value: 'medium' }, { label: 'Lớn', value: 'large' }]}
                  value={imageSize} onChange={setImageSize} colors={colors}
                />
              </View>

              <View style={[styles.configRow, { marginTop: 16 }]}>
                <Text style={[styles.configLabel, { color: colors.textPrimary }]}>Cỡ chữ</Text>
                <Slider
                  style={{ flex: 1, marginLeft: 16 }}
                  minimumValue={10} maximumValue={24} value={fontSize}
                  onValueChange={setFontSize}
                  minimumTrackTintColor={colors.primary}
                />
              </View>

              <Text style={[styles.configSectionTitle, { color: colors.textPrimary }]}>Nội dung hiển thị</Text>
              <View style={styles.checkboxGrid}>
                <Checkbox label="Nhãn" checked={showLabel} onChange={setShowLabel} colors={colors} />
                <Checkbox label="Logo Bateco" checked={watermarkMode === 'misa'} onChange={(checked: boolean) => setWatermarkMode(checked ? 'misa' : 'none')} colors={colors} />
                <Checkbox label="Chủ sở hữu" checked={showOwner} onChange={setShowOwner} colors={colors} />
                <Checkbox label="Logo tích xanh" checked={watermarkMode === 'tick'} onChange={(checked: boolean) => setWatermarkMode(checked ? 'tick' : 'none')} colors={colors} />
                <Checkbox label="Chi tiết chứng thư" checked={showCertDetails} onChange={setShowCertDetails} colors={colors} />
                <Checkbox label="Thời gian" checked={showTime} onChange={setShowTime} colors={colors} />
              </View>
            </View>

            <TouchableOpacity style={[styles.saveBtn, { backgroundColor: colors.primary }]} onPress={handleSave} disabled={saving}>
              {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveBtnText}>Lưu</Text>}
            </TouchableOpacity>

          </ScrollView>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1 },
  headerTitle: { fontSize: 18, fontWeight: '700' },
  content: { flex: 1, padding: 16 },
  
  // Step 1
  topTabs: { flexDirection: 'row', backgroundColor: '#f1f5f9', borderRadius: 8, padding: 4, marginBottom: 16 },
  topTab: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 6 },
  topTabText: { fontSize: 13, fontWeight: '600' },
  tabContentContainer: { flex: 1, borderWidth: 1, borderRadius: 12, borderStyle: 'dashed', position: 'relative' },
  drawArea: { flex: 1, position: 'relative' },
  drawPlaceholder: { position: 'absolute', top: '50%', left: 0, right: 0, textAlign: 'center', color: '#cbd5e1', fontSize: 16, marginTop: -10 },
  clearBtn: { position: 'absolute', bottom: 16, right: 16, padding: 8 },
  nextBtn: { height: 48, borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginTop: 16 },
  nextBtnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  uploadBtn: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 8 },
  uploadBtnText: { marginLeft: 8, fontWeight: '500', color: '#0f172a' },

  // Step 2
  previewWrapper: { borderWidth: 1, borderRadius: 12, overflow: 'hidden', marginBottom: 24, backgroundColor: '#fff' },
  shotContainer: { flexDirection: 'row', minHeight: 200, padding: 16, alignItems: 'center', backgroundColor: '#fff' },
  shotBaseSignature: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  shotDivider: { width: 1, height: '80%', backgroundColor: '#e2e8f0', marginHorizontal: 16 },
  shotDividerVertical: { height: 1, width: '80%', backgroundColor: '#e2e8f0', marginVertical: 6 },
  shotTextContainer: { flex: 1 },
  editBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', padding: 12, borderTopWidth: 1, borderColor: '#e2e8f0' },
  editText: { marginLeft: 6, color: '#64748b', fontWeight: '500' },
  
  configSection: { marginBottom: 24 },
  configRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  configLabel: { width: 80, fontSize: 14, fontWeight: '500' },
  toggleGroup: { flexDirection: 'row', flex: 1, borderWidth: 1, borderRadius: 8, overflow: 'hidden' },
  toggleBtn: { flex: 1, paddingVertical: 8, alignItems: 'center' },
  toggleText: { fontSize: 13, fontWeight: '500' },
  configSectionTitle: { fontSize: 15, fontWeight: '700', marginTop: 16, marginBottom: 12 },
  checkboxGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  checkboxRow: { width: '50%', flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  checkbox: { width: 20, height: 20, borderRadius: 4, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginRight: 8 },
  checkboxLabel: { fontSize: 14 },
  
  saveBtn: { height: 48, borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginBottom: 30 },
  saveBtnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});

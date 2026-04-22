import React, { useEffect, useRef } from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View, Animated, Easing, Image } from 'react-native';
import { LightColors, DarkColors, Radius, Spacing } from '../theme';
import { useTheme } from '../state/ThemeContext';

type Variant = 'error' | 'success' | 'info';

export default function AppAlertModal({
  visible,
  title,
  message,
  onClose,
  variant = 'info',
}: {
  visible: boolean;
  title: string;
  message: string;
  onClose: () => void;
  variant?: Variant;
}) {
  const { isDark } = useTheme();
  const colors = isDark ? DarkColors : LightColors;
  const scaleAnim = useRef(new Animated.Value(0.8)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(scaleAnim, {
          toValue: 1,
          tension: 50,
          friction: 7,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 200,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      scaleAnim.setValue(0.8);
      opacityAnim.setValue(0);
    }
  }, [visible, scaleAnim, opacityAnim]);

  const config = {
    error: { color: colors.error, bg: isDark ? 'rgba(239,68,68,0.1)' : '#fef2f2' },
    success: { color: colors.success, bg: isDark ? 'rgba(16,185,129,0.1)' : '#f0fdf4' },
    info: { color: colors.primary, bg: isDark ? 'rgba(79,70,229,0.1)' : '#eef2ff' },
  }[variant];

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <View style={s.overlay}>
        <Animated.View 
          style={[
            s.card, 
            { 
              backgroundColor: colors.card, 
              borderColor: colors.border,
              opacity: opacityAnim,
              transform: [{ scale: scaleAnim }]
            }
          ]}
        >
          <View style={[s.iconBox, { backgroundColor: config.bg }]}>
            <Image 
              source={require('../../assets/icon-bateco.png')} 
              style={s.logo}
              resizeMode="contain"
            />
          </View>
          
          <Text style={[s.title, { color: colors.textPrimary }]}>{title}</Text>
          <Text style={[s.message, { color: colors.textSecondary }]}>{message}</Text>
          
          <TouchableOpacity 
            style={[s.okBtn, { backgroundColor: config.color }]} 
            onPress={onClose}
            activeOpacity={0.8}
          >
            <Text style={s.okText}>Đồng ý</Text>
          </TouchableOpacity>
        </Animated.View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    borderRadius: Radius.xl,
    padding: 24,
    borderWidth: 1,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowOffset: { width: 0, height: 10 },
    shadowRadius: 20,
    elevation: 12,
  },
  iconBox: {
    width: 72,
    height: 72,
    borderRadius: 36,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
    padding: 10,
  },
  logo: {
    width: '100%',
    height: '100%',
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 8,
  },
  message: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    marginBottom: 24,
  },
  okBtn: {
    width: '100%',
    paddingVertical: 14,
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  okText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '800',
  },
});

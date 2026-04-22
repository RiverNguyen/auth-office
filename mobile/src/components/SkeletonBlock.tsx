import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleProp, StyleSheet, ViewStyle } from 'react-native';
import { Colors, Radius } from '../theme';

export default function SkeletonBlock({
  height = 16,
  width = '100%',
  style,
}: {
  height?: number;
  width?: number | string;
  style?: StyleProp<ViewStyle>;
}) {
  const opacity = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.95,
          duration: 700,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.45,
          duration: 700,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [opacity]);

  const styleObj: any = { height, opacity };
  if (typeof width === 'number') {
    styleObj.width = width;
  } else if (width) {
    styleObj.width = width as any;
  }
  return <Animated.View style={[s.block, styleObj, style]} />;
}

const s = StyleSheet.create({
  block: {
    backgroundColor: Colors.border,
    borderRadius: Radius.md,
  },
});

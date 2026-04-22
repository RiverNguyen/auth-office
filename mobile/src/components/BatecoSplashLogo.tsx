import React, { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Circle, Defs, G, Line, Mask, Path } from 'react-native-svg';

/**
 * Logo + hiệu ứng quét tròn theo assets/bateco-svg.svg (mask + animate stroke-dashoffset).
 */
const VB = 200;
const MASK_R = 50;
const MASK_C = 2 * Math.PI * MASK_R;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

type Props = {
  size?: number;
};

export default function BatecoSplashLogo({ size = 180 }: Props) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let cancelled = false;
    const loop = () => {
      if (cancelled) return;
      progress.setValue(0);
      Animated.timing(progress, {
        toValue: 1,
        duration: 3000,
        easing: Easing.linear,
        useNativeDriver: false,
      }).start(({ finished }) => {
        if (finished && !cancelled) loop();
      });
    };
    loop();
    return () => {
      cancelled = true;
    };
  }, [progress]);

  // Animation disabled as per user request to remove loading effects
  const dashOffset = 0;


  return (
    <View style={{ width: size, height: size, overflow: 'visible', justifyContent: 'center', alignItems: 'center' }}>
      <Svg width={size} height={size} viewBox={`0 0 ${VB} ${VB}`} style={{ overflow: 'visible' }}>
        <Defs>
          <Mask id="batecoSplashMask">
            <Circle cx="100" cy="100" r="100" fill="white" />
            <AnimatedCircle
              cx="100"
              cy="100"
              r={MASK_R}
              fill="none"
              stroke="black"
              strokeWidth="100"
              strokeDasharray={`${MASK_C},${MASK_C}`}
              strokeDashoffset={dashOffset as any}
              transform="rotate(-90 100 100)"
            />
          </Mask>
        </Defs>

        <G mask="url(#batecoSplashMask)">
          <Circle cx="100" cy="100" r="92" fill="none" stroke="#005eb8" strokeWidth="8" />
          <Path d="M100 100 L134.6 80 L100 20 Z" fill="#76bc43" />
          <Path d="M100 100 L65.4 80 L30.8 140 Z" fill="#76bc43" />
          <Path d="M100 100 L100 140 L169.2 140 Z" fill="#76bc43" />
          <Path
            d="M100 20 L30.8 140 L169.2 140 Z"
            fill="none"
            stroke="#005eb8"
            strokeWidth="8"
            strokeLinejoin="round"
          />
          <Line x1="100" y1="20" x2="100" y2="140" stroke="#005eb8" strokeWidth="8" />
          <Line x1="30.8" y1="140" x2="134.6" y2="80" stroke="#005eb8" strokeWidth="8" />
          <Line x1="169.2" y1="140" x2="65.4" y2="80" stroke="#005eb8" strokeWidth="8" />
          <Circle cx="100" cy="100" r="10" fill="#ed1c24" />
        </G>

        <Circle
          cx="100"
          cy="100"
          r="92"
          fill="none"
          stroke="#005eb8"
          strokeWidth="1"
          strokeOpacity={0.2}
        />
      </Svg>
    </View>
  );
}

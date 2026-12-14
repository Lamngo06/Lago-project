import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { colors } from '../../../shared/theme/tokens';

interface AnimatedMotorcycleAvatarProps {
  /** Accent color (turns fiery red/orange when > 60 km/h) */
  isHighSpeed?: boolean;
  /** Direction in degrees (0 = North/Up) when map is not already heading-locked */
  rotationDeg?: number;
}

/**
 * Sleek animated top-down sport-touring motorcycle avatar for Motorbike Mode.
 * Features a glowing LED headlight beam, subtle riding vibration, and animated speed wind trails.
 */
export function AnimatedMotorcycleAvatar({
  isHighSpeed = false,
  rotationDeg = 0,
}: AnimatedMotorcycleAvatarProps) {
  const rideAnim = useRef(new Animated.Value(0)).current;
  const trailAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const bounceLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(rideAnim, {
          toValue: 1,
          duration: isHighSpeed ? 140 : 240,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(rideAnim, {
          toValue: 0,
          duration: isHighSpeed ? 140 : 240,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    const streakLoop = Animated.loop(
      Animated.timing(trailAnim, {
        toValue: 1,
        duration: isHighSpeed ? 320 : 560,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    bounceLoop.start();
    streakLoop.start();
    return () => {
      bounceLoop.stop();
      streakLoop.stop();
    };
  }, [isHighSpeed, rideAnim, trailAnim]);

  const bikeTranslateY = rideAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.8, -1.2],
  });

  const streakTranslateY = trailAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 10],
  });

  const streakOpacity = trailAnim.interpolate({
    inputRange: [0, 0.3, 1],
    outputRange: [0.1, 0.85, 0],
  });

  const primary = isHighSpeed ? colors.red : colors.cyan;
  const secondary = isHighSpeed ? colors.orange : '#34D399';

  return (
    <View
      style={[
        styles.container,
        { transform: [{ rotate: `${Math.round(rotationDeg)}deg` }] },
      ]}
      collapsable={false}
    >
      {/* Animated trailing speed wind streaks behind rear wheel */}
      <Animated.View
        style={[
          styles.windWrap,
          {
            opacity: streakOpacity,
            transform: [{ translateY: streakTranslateY }],
          },
        ]}
      >
        <View style={[styles.windStreak, { backgroundColor: primary }]} />
        <View style={[styles.windStreak, styles.windStreakCenter, { backgroundColor: secondary }]} />
        <View style={[styles.windStreak, { backgroundColor: primary }]} />
      </Animated.View>

      {/* Main Motorcycle Body + LED Headlight Beam */}
      <Animated.View style={{ transform: [{ translateY: bikeTranslateY }] }}>
        <Svg width={56} height={64} viewBox="0 0 56 64">
          <Defs>
            <LinearGradient id="headlightBeam" x1="0.5" y1="1" x2="0.5" y2="0">
              <Stop offset="0" stopColor={primary} stopOpacity="0.65" />
              <Stop offset="1" stopColor={primary} stopOpacity="0" />
            </LinearGradient>
            <LinearGradient id="chassisGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={primary} stopOpacity="1" />
              <Stop offset="1" stopColor={secondary} stopOpacity="1" />
            </LinearGradient>
          </Defs>

          {/* Glowing LED Headlight Cone */}
          <Path d="M23 20 L11 2 L45 2 L33 20 Z" fill="url(#headlightBeam)" />

          {/* Subtle Neon Ground Halo */}
          <Circle cx={28} cy={38} r={19} fill={primary} fillOpacity={0.18} />

          {/* Front Wheel */}
          <Rect x={25.5} y={14} width={5} height={10} rx={2.5} fill="#0F172A" stroke="#E2E8F0" strokeWidth={1.2} />

          {/* Rear Wheel */}
          <Rect x={24.8} y={47} width={6.4} height={11} rx={3} fill="#0F172A" stroke="#E2E8F0" strokeWidth={1.2} />

          {/* Handlebars + Mirrors */}
          <Path
            d="M15 26 Q28 22 41 26"
            stroke="#F8FAFC"
            strokeWidth={3.2}
            strokeLinecap="round"
            fill="none"
          />
          <Circle cx={14.5} cy={26} r={2} fill={primary} />
          <Circle cx={41.5} cy={26} r={2} fill={primary} />

          {/* Sport Fairing / Fuel Tank / Seat */}
          <Path
            d="M28 19 C33 21 35 28 34 38 L32 51 L24 51 L22 38 C21 28 23 21 28 19 Z"
            fill="url(#chassisGrad)"
            stroke="#FFFFFF"
            strokeWidth={1.4}
          />

          {/* Bright LED Headlight Core */}
          <Circle cx={28} cy={21} r={2.3} fill="#FFFFFF" />

          {/* Rider Shoulders & Full-Face Helmet */}
          <Path
            d="M20 35 C20 31 36 31 36 35 L34 42 C32 44 24 44 22 42 Z"
            fill="#0B1120"
            stroke="#CBD5E1"
            strokeWidth={1.2}
          />
          <Circle cx={28} cy={34.5} r={5.4} fill="#FFFFFF" stroke="#06080D" strokeWidth={1.4} />
          {/* Visor */}
          <Path d="M23.8 32.5 Q28 30 32.2 32.5" stroke={primary} strokeWidth={2.2} strokeLinecap="round" fill="none" />

          {/* Tail Brake Light */}
          <Rect x={25.5} y={49.5} width={5} height={2.2} rx={1} fill="#FF2E54" />
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: 60,
    height: 68,
    alignItems: 'center',
    justifyContent: 'center',
  },
  windWrap: {
    position: 'absolute',
    bottom: 0,
    flexDirection: 'row',
    gap: 5,
    alignItems: 'flex-start',
  },
  windStreak: {
    width: 2,
    height: 9,
    borderRadius: 1,
  },
  windStreakCenter: {
    height: 13,
  },
});

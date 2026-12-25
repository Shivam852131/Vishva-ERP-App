import { CARD_WIDTH, holoStyles } from './constants';
import React, { useRef, useEffect } from 'react';
import { View, Animated } from 'react-native';

export default function HolographicOverlay() {
  const shimmerX = useRef(new Animated.Value(-1)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(shimmerX, { toValue: 1, duration: 3000, useNativeDriver: true }),
        Animated.timing(shimmerX, { toValue: -1, duration: 0, useNativeDriver: true }),
      ]),
    ).start();
  }, []);

  const translateX = shimmerX.interpolate({
    inputRange: [-1, 1],
    outputRange: [-CARD_WIDTH, CARD_WIDTH * 2],
  });

  return (
    <View style={holoStyles.container} pointerEvents="none">
      <Animated.View
        style={[holoStyles.shimmer, { transform: [{ translateX }] }]}
      />
    </View>
  );
}

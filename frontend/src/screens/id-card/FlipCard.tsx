import { CARD_WIDTH, CARD_HEIGHT } from './constants';
import FrontCard from './FrontCard';
import BackCard from './BackCard';
import { View, StyleSheet, Pressable, Animated } from 'react-native';
import { theme } from '@/src/theme';

export default function FlipCard({
  backInterpolate, backOpacity, cardBackRef, cardFrontRef, flipCard, frontInterpolate,
  frontOpacity, glowScale, user,
}: any) {
  return (
          <Animated.View style={[styles.cardShadow, { transform: [{ scale: glowScale }] }]}>
            <Pressable onPress={flipCard} accessibilityLabel="Flip card" accessibilityRole="button" hitSlop={8}>
              <View style={[styles.cardContainer, { height: CARD_HEIGHT }]}>
                <Animated.View style={[styles.cardWrapper, { opacity: frontOpacity, transform: [{ rotateY: frontInterpolate }] }]}>
                  <FrontCard user={user} cardRef={cardFrontRef} />
                </Animated.View>
                <Animated.View style={[styles.cardWrapper, styles.cardBackWrapper, { opacity: backOpacity, transform: [{ rotateY: backInterpolate }] }]}>
                  <BackCard user={user} cardRef={cardBackRef} />
                </Animated.View>
              </View>
            </Pressable>
          </Animated.View>
  );
}

const styles = StyleSheet.create({
  cardShadow: {
    shadowColor: theme.colors.idCardTeal,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 24,
    elevation: 12,
  },
  cardContainer: { width: CARD_WIDTH, alignSelf: 'center' },
  cardWrapper: { position: 'absolute', width: CARD_WIDTH, backfaceVisibility: 'hidden' },
  cardBackWrapper: { transform: [{ rotateY: '180deg' }] }
});

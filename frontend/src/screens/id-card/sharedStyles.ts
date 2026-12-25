import { StyleSheet } from 'react-native';
import { theme } from '@/src/theme';
import { CARD_WIDTH, CARD_HEIGHT } from './constants';

// Style keys consumed by more than one component of this screen.
export default StyleSheet.create({
  card: {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: theme.colors.white,
  },
  btnPressed: { opacity: 0.8, transform: [{ scale: 0.97 }] }
});

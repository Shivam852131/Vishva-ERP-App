import { StyleSheet } from 'react-native';
import { theme } from '@/src/theme';

// Style keys consumed by more than one component of this screen.
export default StyleSheet.create({
  sectionTitle: { fontSize: 16, fontWeight: '800', color: theme.colors.onSurface, marginTop: theme.spacing.xl, marginBottom: theme.spacing.md }
});

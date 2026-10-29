import { StyleSheet } from 'react-native';
import { theme } from '@/src/theme';

// Style keys consumed by more than one component of this screen.
export default StyleSheet.create({
  modalTitle: { fontSize: 16, fontWeight: '800', color: theme.colors.onSurface },
  metaText: { fontSize: 11, color: theme.colors.muted, fontWeight: '600' },
  sectionLabel: { fontSize: 13, fontWeight: '800', color: theme.colors.onSurface },
  bodyText: { fontSize: 13, color: theme.colors.muted, lineHeight: 19 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { backgroundColor: theme.colors.brandTertiary, borderRadius: theme.radius.sm, paddingHorizontal: theme.screen.pad(9), paddingVertical: 4 },
  chipText: { fontSize: 11, color: theme.colors.onBrandTertiary, fontWeight: '700' },
  sheetBackdrop: { flex: 1, backgroundColor: theme.colors.overlay, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderTopLeftRadius: theme.radius.xl, borderTopRightRadius: theme.radius.xl,
    padding: theme.screen.pad(theme.spacing.xl), maxHeight: '88%',
  },
  modalHeaderPlain: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: theme.spacing.lg },
  inputLabel: { fontSize: 12, fontWeight: '700', color: theme.colors.onSurface }
});

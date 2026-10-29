import { StyleSheet } from 'react-native';
import { theme } from '@/src/theme';

// Style keys consumed by more than one component of this screen.
export default StyleSheet.create({
  removeBtn: {
    width: 28,
    height: 28,
    borderRadius: theme.radius.xs,
    backgroundColor: theme.colors.surfaceTertiary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetBackdrop: { flex: 1, backgroundColor: theme.colors.overlay, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderTopLeftRadius: theme.radius.xl,
    borderTopRightRadius: theme.radius.xl,
    paddingHorizontal: theme.screen.pad(theme.spacing.xl),
    paddingTop: theme.spacing.lg,
    paddingBottom: theme.spacing.xxxl,
    maxHeight: '88%',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.md,
  },
  modalTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.onSurface },
  modalSubtitle: { fontSize: 11, color: theme.colors.muted, marginTop: 2 },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: theme.colors.surfaceTertiary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formContent: { gap: 12 }
});

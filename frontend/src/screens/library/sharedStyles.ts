import { StyleSheet } from 'react-native';
import { theme } from '@/src/theme';

// Style keys consumed by more than one component of this screen.
export default StyleSheet.create({
  sectionHeaderTitle: { fontSize: 15, fontWeight: '800', color: theme.colors.onSurface },
  sectionHeaderSub: { fontSize: 11, color: theme.colors.muted, marginTop: 1 },
  issueList: { gap: 12 },
  sectionHeader: { marginBottom: 14 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderTopLeftRadius: theme.radius.xl,
    borderTopRightRadius: theme.radius.xl,
    padding: theme.screen.pad(theme.spacing.xl),
    paddingBottom: 40,
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  modalTitle: { fontSize: 16, fontWeight: '800', color: theme.colors.onSurface },
  closeBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: theme.colors.surfaceTertiary, alignItems: 'center', justifyContent: 'center' },
  inputLabel: { fontSize: 12, fontWeight: '700', color: theme.colors.onSurface, marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.screen.pad(12),
    paddingVertical: 9,
    fontSize: 13,
    color: theme.colors.onSurface,
    marginBottom: 12,
  },
  submitBtn: { backgroundColor: theme.colors.brandPrimary, paddingVertical: 12, borderRadius: theme.radius.pill, alignItems: 'center', marginTop: 8 },
  submitBtnText: { color: theme.colors.white, fontSize: 14, fontWeight: '800' }
});

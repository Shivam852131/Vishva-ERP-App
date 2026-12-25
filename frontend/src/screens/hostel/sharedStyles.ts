import { StyleSheet } from 'react-native';
import { theme } from '@/src/theme';

// Style keys consumed by more than one component of this screen.
export default StyleSheet.create({
  cardList: { gap: 12 },
  circulationHeaderBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  sectionHeaderTitle: { fontSize: 15, fontWeight: '800', color: theme.colors.onSurface },
  sectionHeaderSub: { fontSize: 11, color: theme.colors.muted, marginTop: 1 },
  adminIssueBtnSmall: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: theme.colors.teal600, paddingHorizontal: theme.screen.pad(10), paddingVertical: 6, borderRadius: theme.radius.pill },
  adminIssueBtnTextSmall: { color: theme.colors.white, fontSize: 11, fontWeight: '700' },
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
  submitBtn: { backgroundColor: theme.colors.teal600, paddingVertical: 12, borderRadius: theme.radius.pill, alignItems: 'center', marginTop: 8 },
  submitBtnText: { color: theme.colors.white, fontSize: 14, fontWeight: '800' },
  modalChip: { paddingHorizontal: theme.screen.pad(12), paddingVertical: 6, borderRadius: theme.radius.sm, backgroundColor: theme.colors.surfaceTertiary, marginRight: 8, borderWidth: 1, borderColor: theme.colors.border },
  modalChipActive: { backgroundColor: theme.colors.teal100, borderColor: theme.colors.teal600 },
  modalChipText: { fontSize: 11, color: theme.colors.onSurface },
  modalChipTextActive: { color: theme.colors.teal700, fontWeight: '700' }
});

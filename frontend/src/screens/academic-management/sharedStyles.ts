import { StyleSheet } from 'react-native';
import { theme } from '@/src/theme';

// Style keys consumed by more than one component of this screen.
export default StyleSheet.create({
  list: { padding: theme.screen.pad(theme.spacing.lg), gap: 10, paddingBottom: 120 },
  rowCard: { padding: theme.screen.pad(theme.spacing.md) },
  rowMain: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBox: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { color: theme.colors.onSurface, fontWeight: '700', fontSize: 14 },
  meta: { color: theme.colors.muted, fontSize: 11, marginTop: 2 },
  rowActions: { flexDirection: 'row', gap: 14, marginTop: 10, marginLeft: 48 },
  miniBtn: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  miniTxt: { fontSize: 12, fontWeight: '700', color: theme.colors.brand },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 4 },
  hint: { color: theme.colors.muted, fontSize: 12, fontStyle: 'italic', paddingHorizontal: theme.screen.pad(4) },
  codeBadge: { paddingHorizontal: theme.screen.pad(8), paddingVertical: 6, borderRadius: theme.radius.sm, backgroundColor: theme.colors.surfaceTertiary, borderWidth: 1, borderColor: theme.colors.border },
  codeBadgeTxt: { fontSize: 11, fontWeight: '800', color: theme.colors.onSurfaceTertiary, letterSpacing: 0.3 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: theme.colors.surfaceSecondary, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: theme.screen.pad(theme.spacing.xl), maxHeight: '85%' },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: theme.spacing.sm },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: theme.colors.onSurface },
  label: { color: theme.colors.onSurfaceTertiary, fontSize: 13, fontWeight: '600', marginTop: 12, marginBottom: 6 },
  input: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, padding: theme.screen.pad(13), fontSize: 15, color: theme.colors.onSurface },
  err: { color: theme.colors.error, marginTop: 12, fontSize: 13 },
  cta: { backgroundColor: theme.colors.brandPrimary, paddingVertical: 15, borderRadius: theme.radius.md, marginTop: theme.spacing.lg, alignItems: 'center' },
  ctaTxt: { color: theme.colors.onBrandPrimary, fontWeight: '700', fontSize: 15 }
});

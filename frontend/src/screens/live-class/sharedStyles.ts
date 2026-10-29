import { StyleSheet } from 'react-native';
import { theme } from '@/src/theme';

// Style keys consumed by more than one component of this screen.
export default StyleSheet.create({
  pillLive: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: theme.screen.pad(7), paddingVertical: 2, borderRadius: theme.radius.pill, backgroundColor: theme.colors.red600 },
  pillLiveDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: theme.colors.white },
  pillLiveText: { fontSize: 9, fontWeight: '900', color: theme.colors.white, letterSpacing: 0.6 },
  panelWrap: { flex: 1 },
  panelScrollContent: { padding: theme.screen.pad(theme.spacing.lg), gap: theme.spacing.sm },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: theme.spacing.sm, padding: theme.screen.pad(theme.spacing.md), borderTopWidth: 1, borderTopColor: theme.colors.border, backgroundColor: theme.colors.surfaceSecondary },
  composerInput: { flex: 1, maxHeight: 90, minHeight: 40, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.lg, paddingHorizontal: theme.screen.pad(12), paddingVertical: 10, fontSize: 13, color: theme.colors.onSurface, backgroundColor: theme.colors.surface },
  sendBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: theme.colors.brandPrimary, alignItems: 'center', justifyContent: 'center' },
  sendBtnDisabled: { opacity: 0.4 },
  disabledBar: { padding: theme.screen.pad(theme.spacing.lg), borderTopWidth: 1, borderTopColor: theme.colors.border, alignItems: 'center' },
  disabledText: { fontSize: 12, color: theme.colors.muted, fontWeight: '600' }
});

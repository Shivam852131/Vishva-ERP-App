import { StyleSheet } from 'react-native';
import { theme } from '@/src/theme';

// Style keys consumed by more than one component of this screen.
export default StyleSheet.create({
  stepContainer: { flex: 1 },
  cta: { flexDirection: 'row', gap: 8, paddingHorizontal: theme.screen.pad(20), paddingVertical: 14, borderRadius: theme.radius.pill, alignItems: 'center', justifyContent: 'center' },
  ctaTxt: { color: theme.colors.white, fontWeight: '800', fontSize: 13 },
  camWrap: { flex: 1, marginHorizontal: theme.spacing.lg, marginVertical: 8, borderRadius: theme.radius.lg, overflow: 'hidden', backgroundColor: theme.colors.slate950, alignItems: 'center', justifyContent: 'center', minHeight: 330, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  permBox: { alignItems: 'center', padding: theme.screen.pad(theme.spacing.xl), gap: 12 },
  permTitle: { color: theme.colors.white, fontSize: 16, fontWeight: '800' },
  permSub: { color: 'rgba(255,255,255,0.6)', fontSize: 12, textAlign: 'center', lineHeight: 18 },
  faceFrame: { width: 220, height: 280, borderRadius: 140, borderWidth: 2, borderColor: theme.colors.success, position: 'absolute' },
  corner: { position: 'absolute', width: 24, height: 24, borderColor: theme.colors.success },
  cornerTL: { top: '22%', left: '18%', borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 8 },
  cornerTR: { top: '22%', right: '18%', borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 8 },
  cornerBL: { bottom: '26%', left: '18%', borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 8 },
  cornerBR: { bottom: '26%', right: '18%', borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 8 },
  processingOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(11,15,25,0.85)', alignItems: 'center', justifyContent: 'center', gap: 12, zIndex: 20 },
  processingTxt: { color: theme.colors.white, fontWeight: '700', fontSize: 13 },
  errorBar: { flexDirection: 'row', alignItems: 'center', gap: 6, marginHorizontal: theme.spacing.lg, marginBottom: 8, padding: theme.screen.pad(10), backgroundColor: 'rgba(239,68,68,0.12)', borderRadius: 8, borderWidth: 1, borderColor: 'rgba(239,68,68,0.3)' },
  errTxt: { color: theme.colors.error, fontSize: 12, flex: 1 },
  actions: { flexDirection: 'row', gap: 10, paddingHorizontal: theme.screen.pad(theme.spacing.lg), paddingVertical: 14, backgroundColor: theme.colors.darkNavy, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.06)' },
  secondaryBtn: { flexDirection: 'row', gap: 6, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.15)', paddingHorizontal: theme.screen.pad(16), paddingVertical: 14, borderRadius: theme.radius.pill, alignItems: 'center', justifyContent: 'center' },
  secondaryTxt: { color: theme.colors.slate400, fontWeight: '700', fontSize: 13 },
  enrollCenter: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: theme.screen.pad(theme.spacing.xl) },
  reviewActions: { flexDirection: 'row', gap: 10, paddingHorizontal: theme.screen.pad(theme.spacing.md), marginTop: 10, alignSelf: 'stretch' },
  successRing: { padding: theme.screen.pad(18), borderRadius: 60, backgroundColor: 'rgba(16,185,129,0.1)', borderWidth: 3, borderColor: 'rgba(16,185,129,0.35)' },
  successTitle: { color: theme.colors.white, fontSize: 22, fontWeight: '800', marginTop: 16, marginBottom: 4 },
  successSub: { color: 'rgba(255,255,255,0.6)', fontSize: 12, textAlign: 'center', marginBottom: 12, paddingHorizontal: theme.screen.pad(theme.spacing.lg) },
  successFeatures: { gap: 8, alignSelf: 'stretch', paddingHorizontal: theme.screen.pad(theme.spacing.md), marginBottom: theme.spacing.xl },
  successFeatureItem: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: theme.screen.pad(10), backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 8 },
  successFeatureTxt: { color: 'rgba(255,255,255,0.7)', fontSize: 12 }
});

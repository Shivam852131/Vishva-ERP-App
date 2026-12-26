import { StyleSheet } from 'react-native';
import { theme } from '@/src/theme';

export const fmtINR = (value?: number | null): string => {
  const n = Number(value) || 0;
  const sign = n < 0 ? '-' : '';
  return `${sign}₹${Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
};

export const fmtDate = (iso?: string | null): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const statusVariant = (status?: string): 'success' | 'warning' | 'danger' | 'info' | 'neutral' => {
  const s = String(status || '').toLowerCase();
  if (['paid', 'received', 'won', 'hired', 'done', 'completed', 'active', 'converted', 'accepted'].includes(s)) return 'success';
  if (['overdue', 'rejected', 'cancelled', 'lost', 'reversed', 'blocked'].includes(s)) return 'danger';
  if (['submitted', 'partial', 'partially_received', 'pending', 'review', 'on_hold', 'proposal', 'negotiation', 'screening'].includes(s)) return 'warning';
  if (['posted', 'approved', 'sent', 'confirmed', 'in_progress', 'interview', 'offered', 'new', 'qualified'].includes(s)) return 'info';
  return 'neutral';
};

export const isAdminRole = (role?: string | null): boolean =>
  role === 'super_admin' || role === 'superadmin' || role === 'college_admin' || role === 'collegeAdmin';

export const isFinanceRole = (role?: string | null): boolean =>
  isAdminRole(role) || role === 'accountant';

export const ROLE_ACCENT: Record<string, string> = {
  super_admin: '#65A30D',
  college_admin: '#E11D48',
  accountant: '#DB2777',
  librarian: '#059669',
  warden: '#D97706',
  transport: '#0284C7',
  faculty: '#0D9488',
};

export const ceStyles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  kpiCard: {
    flex: 1,
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 12,
  },
  kpiLabel: { fontSize: 11, fontWeight: '600', color: theme.colors.muted },
  kpiVal: { fontSize: 18, fontWeight: '800', color: theme.colors.onSurface, marginTop: 4 },
  kpiSub: { fontSize: 11, color: theme.colors.muted, marginTop: 2 },
  itemRow: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    gap: 4,
  },
  itemTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.onSurface },
  itemSub: { fontSize: 12, color: theme.colors.muted },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  btn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: theme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPrimary: { backgroundColor: '#4F46E5' },
  btnSuccess: { backgroundColor: '#059669' },
  btnDanger: { backgroundColor: '#E11D48' },
  btnSoft: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border },
  btnTxt: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  btnSoftTxt: { fontSize: 12, fontWeight: '700', color: theme.colors.onSurface },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: theme.colors.onSurface,
    marginBottom: 10,
  },
  label: { fontSize: 12, fontWeight: '700', color: theme.colors.muted, marginBottom: 4 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    maxHeight: '85%',
  },
  modalTitle: { fontSize: 17, fontWeight: '800', color: theme.colors.onSurface, marginBottom: 12 },
  empty: { fontSize: 13, color: theme.colors.muted, textAlign: 'center', paddingVertical: 14 },
  actionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  progressTrack: {
    height: 6,
    borderRadius: 99,
    backgroundColor: theme.colors.border,
    overflow: 'hidden',
    marginTop: 6,
  },
  progressFill: { height: '100%', borderRadius: 99, backgroundColor: '#4F46E5' },
  sectionBar: { flexDirection: 'row', gap: 6, marginBottom: 12, flexWrap: 'wrap' },
  pillBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  pillBtnTxt: { fontSize: 12, fontWeight: '700', color: theme.colors.muted },
});

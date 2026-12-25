import { LEAVE_TYPES, DATE_REGEX } from './constants';
import type { LeaveType } from './constants';
import { Clock, CheckCircle2, XCircle, AlertTriangle } from 'lucide-react-native';
import { theme } from '@/src/theme';

export function extractLeaveType(reason: string): LeaveType {
  for (const t of LEAVE_TYPES) {
    if (reason.includes(`[${t.label}]`)) return t;
  }
  return LEAVE_TYPES[0];
}

export function cleanReason(reason: string): string {
  return reason.replace(/\[.*?\]\s*/, '');
}

export function formatLeaveDate(dateStr: string): string {
  if (dateStr.includes(' to ')) {
    const [start, end] = dateStr.split(' to ');
    return `${start} → ${end}`;
  }
  return dateStr;
}

export function getTimeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function validateDate(dateStr: string): boolean {
  if (!DATE_REGEX.test(dateStr)) return false;
  const date = new Date(dateStr);
  return !isNaN(date.getTime());
}

export function isDateBefore(a: string, b: string): boolean {
  return new Date(a).getTime() < new Date(b).getTime();
}

export function getStatusColor(status: string): string {
  switch (status) {
    case 'pending': return theme.colors.warning;
    case 'approved': return theme.colors.success;
    case 'rejected': return theme.colors.error;
    default: return theme.colors.muted;
  }
}

export function getStatusIcon(status: string, size = 14) {
  switch (status) {
    case 'pending': return <Clock size={size} color={theme.colors.warning} />;
    case 'approved': return <CheckCircle2 size={size} color={theme.colors.success} />;
    case 'rejected': return <XCircle size={size} color={theme.colors.error} />;
    default: return <AlertTriangle size={size} color={theme.colors.muted} />;
  }
}

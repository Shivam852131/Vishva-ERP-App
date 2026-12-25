import { STATUS_COLORS } from './constants';
import { theme } from '@/src/theme';

export function statusStyle(s: string) {
  return STATUS_COLORS[s] || { bg: theme.colors.surfaceTertiary, fg: theme.colors.muted };
}

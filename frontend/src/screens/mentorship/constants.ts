import { theme } from '@/src/theme';

export const STATUS_COLORS: Record<string, { bg: string; fg: string }> = {
  active:   { bg: theme.colors.green100, fg: theme.colors.green600 },
  pending:  { bg: theme.colors.amber100, fg: theme.colors.amber600 },
  scheduled:{ bg: theme.colors.blue100, fg: theme.colors.blue600 },
  completed:{ bg: theme.colors.green100, fg: theme.colors.green600 },
  cancelled:{ bg: theme.colors.red100, fg: theme.colors.red600 },
  no_show:  { bg: theme.colors.red100, fg: theme.colors.red600 },
};

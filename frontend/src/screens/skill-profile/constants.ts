import { theme } from '@/src/theme';

export const LEVEL_COLORS: Record<string, string> = {
  novice: theme.colors.borderStrong,
  beginner: theme.colors.warning,
  intermediate: theme.colors.info,
  advanced: theme.colors.success,
  expert: theme.colors.violet600,
};

export const LEVEL_BG: Record<string, string> = {
  novice: theme.colors.surfaceTertiary,
  beginner: theme.colors.amber50,
  intermediate: theme.colors.onInfo,
  advanced: theme.colors.emerald50,
  expert: theme.colors.violet50,
};

export const CATEGORY_LABELS: Record<string, string> = {
  programming: 'Programming',
  data: 'Data',
  design: 'Design',
  business: 'Business',
  communication: 'Communication',
  core_engineering: 'Core Engineering',
};

export const CATEGORY_ICONS: Record<string, string> = {
  programming: '💻',
  data: '📊',
  design: '🎨',
  business: '💼',
  communication: '🗣️',
  core_engineering: '⚙️',
};

export const RATING_STEPS = [
  { value: 20, label: 'Aware' },
  { value: 40, label: 'Practising' },
  { value: 60, label: 'Confident' },
  { value: 80, label: 'Strong' },
  { value: 95, label: 'Expert' },
];

import { theme } from '@/src/theme';

export function getScoreColor(score: number): string {
  if (score >= 88) return theme.colors.violet600;
  if (score >= 70) return theme.colors.success;
  if (score >= 45) return theme.colors.info;
  if (score >= 25) return theme.colors.warning;
  return theme.colors.borderStrong;
}

export function getLevelIcon(level: string): string {
  switch (level) {
    case 'expert': return '🏆';
    case 'advanced': return '🎯';
    case 'intermediate': return '📈';
    case 'beginner': return '🌱';
    default: return '📋';
  }
}

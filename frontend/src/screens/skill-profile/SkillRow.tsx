import { LEVEL_COLORS, LEVEL_BG } from './constants';
import { getScoreColor, getLevelIcon } from './helpers';
import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { BadgeCheck, Trash2 } from 'lucide-react-native';
import type { SkillEntry } from '@/src/types';
import { theme } from '@/src/theme';

export default function SkillRow({ skill, onRemove }: { skill: SkillEntry; onRemove: () => void }) {
  const scoreColor = getScoreColor(skill.score);

  return (
    <View style={styles.skillRow}>
      <View style={styles.skillRowLeft}>
        <View style={[styles.skillLevelIcon, { backgroundColor: LEVEL_BG[skill.level] || theme.colors.surfaceTertiary }]}>
          <Text style={{ fontSize: 14 }}>{getLevelIcon(skill.level)}</Text>
        </View>
        <View style={styles.skillInfo}>
          <View style={styles.skillNameRow}>
            <Text style={styles.skillName} numberOfLines={1}>{skill.name}</Text>
            {skill.verified && <BadgeCheck size={13} color={theme.colors.success} />}
          </View>
          <Text style={styles.skillMeta} numberOfLines={1}>
            {skill.verified
              ? `Verified · ${skill.assessment_score}%`
              : 'Self-rated'}
            {skill.endorsement_count > 0 ? ` · ${skill.endorsement_count} endorsements` : ''}
          </Text>
        </View>
      </View>
      <View style={styles.skillRowRight}>
        <View style={[styles.scoreBadge, { backgroundColor: scoreColor + '15' }]}>
          <Text style={[styles.scoreText, { color: scoreColor }]}>{skill.score}%</Text>
        </View>
        <View style={[styles.levelPill, { backgroundColor: LEVEL_BG[skill.level] || theme.colors.surfaceTertiary }]}>
          <Text style={[styles.levelText, { color: LEVEL_COLORS[skill.level] || theme.colors.muted }]}>
            {skill.level_label}
          </Text>
        </View>
        <Pressable onPress={onRemove} style={sharedStyles.removeBtn} accessibilityLabel={`Remove ${skill.name}`} accessibilityRole="button" hitSlop={8}>
          <Trash2 size={13} color={theme.colors.muted} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  skillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.screen.pad(theme.spacing.md),
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  skillRowLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, marginRight: 8 },
  skillLevelIcon: {
    width: 30,
    height: 30,
    borderRadius: theme.radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skillInfo: { flex: 1 },
  skillNameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  skillName: { fontSize: 13, fontWeight: '600', color: theme.colors.onSurface, flexShrink: 1 },
  skillMeta: { fontSize: 10, color: theme.colors.muted, marginTop: 1 },
  skillRowRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  scoreBadge: {
    paddingHorizontal: theme.screen.pad(7),
    paddingVertical: 3,
    borderRadius: theme.radius.xs,
    minWidth: 42,
    alignItems: 'center',
  },
  scoreText: { fontSize: 11, fontWeight: '800' },
  levelPill: {
    paddingHorizontal: theme.screen.pad(8),
    paddingVertical: 3,
    borderRadius: theme.radius.xs,
    minWidth: 64,
    alignItems: 'center',
  },
  levelText: { fontSize: 9, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.3 }
});

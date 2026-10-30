import { View, Text, StyleSheet } from 'react-native';
import { LinearGradient } from '@/src/components/LinearGradient';
import { CheckCircle2, AlertTriangle, ShieldCheck } from 'lucide-react-native';
import { theme } from '@/src/theme';
import { AsyncView } from '@/src/ui';

export default function WardSummary({
  absentClasses, attendedClasses, child, isEligible, overallPercentage, parentData,
  parentError, parentLoading, refreshParent, totalClasses,
}: any) {
  return (
          <AsyncView loading={parentLoading && !parentData} error={parentError} onRetry={refreshParent}>
          <LinearGradient
            colors={isEligible ? [theme.colors.emerald800, theme.colors.emerald700, theme.colors.success] : [theme.colors.red800, theme.colors.red700, theme.colors.error]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.wardCard}
          >
            <View style={styles.wardCardTop}>
              <View style={styles.wardAvatar}>
                <Text style={styles.wardAvatarText}>
                  {child?.name ? child.name[0].toUpperCase() : 'S'}
                </Text>
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.wardName} numberOfLines={1}>
                  {child?.name || 'Enrolled Student'}
                </Text>
                <Text style={styles.wardMeta}>
                  {child?.department || 'Department of Engg'} · Year {child?.year || 1} · {child?.student_id || 'ID: Active'}
                </Text>
              </View>
              <View style={[styles.statusBadge, { backgroundColor: isEligible ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.3)' }]}>
                <ShieldCheck size={14} color={theme.colors.white} />
                <Text style={styles.statusBadgeText}>
                  {isEligible ? 'Eligible' : 'Defaulter'}
                </Text>
              </View>
            </View>

            {/* Attendance Circular Dial & Health Metrics */}
            <View style={styles.wardGaugeRow}>
              <View style={styles.dialContainer}>
                <View style={[styles.dialOuter, { borderColor: isEligible ? theme.colors.emerald400 : theme.colors.red300 }]}>
                  <Text style={styles.dialValue}>{overallPercentage}%</Text>
                  <Text style={styles.dialLabel}>Aggregate</Text>
                </View>
              </View>

              <View style={styles.metricsCol}>
                <View style={styles.metricItem}>
                  <Text style={styles.metricLabel}>Total Sessions</Text>
                  <Text style={styles.metricValue}>{totalClasses}</Text>
                </View>
                <View style={styles.metricDivider} />
                <View style={styles.metricItem}>
                  <Text style={styles.metricLabel}>Present</Text>
                  <Text style={[styles.metricValue, { color: theme.colors.emerald100 }]}>{attendedClasses}</Text>
                </View>
                <View style={styles.metricDivider} />
                <View style={styles.metricItem}>
                  <Text style={styles.metricLabel}>Missed</Text>
                  <Text style={[styles.metricValue, { color: theme.colors.red100 }]}>{absentClasses}</Text>
                </View>
              </View>
            </View>

            {/* University 75% Regulatory Status */}
            <View style={styles.thresholdBanner}>
              {isEligible ? (
                <View style={styles.thresholdRow}>
                  <CheckCircle2 size={16} color={theme.colors.emerald200} />
                  <Text style={styles.thresholdText}>
                    Exceeds minimum 75% university examination criteria.
                  </Text>
                </View>
              ) : (
                <View style={styles.thresholdRow}>
                  <AlertTriangle size={16} color={theme.colors.yellow200} />
                  <Text style={[styles.thresholdText, { color: theme.colors.yellow200 }]}>
                    Attention: Ward attendance is below the 75% mandatory threshold.
                  </Text>
                </View>
              )}
            </View>
          </LinearGradient>
          </AsyncView>
  );
}

const styles = StyleSheet.create({
  wardCard: {
    borderRadius: theme.radius.xl,
    padding: theme.screen.pad(theme.spacing.lg),
    ...theme.shadow.md,
  },
  wardCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  wardAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  wardAvatarText: {
    color: theme.colors.white,
    fontSize: 20,
    fontWeight: '800',
  },
  wardName: {
    fontSize: 18,
    fontWeight: '800',
    color: theme.colors.white,
  },
  wardMeta: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.85)',
    marginTop: 2,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: theme.screen.pad(10),
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
  },
  statusBadgeText: {
    color: theme.colors.white,
    fontSize: 12,
    fontWeight: '700',
  },
  wardGaugeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
  },
  dialContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialOuter: {
    width: 90,
    height: 90,
    borderRadius: 45,
    borderWidth: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.15)',
  },
  dialValue: {
    fontSize: 22,
    fontWeight: '900',
    color: theme.colors.white,
  },
  dialLabel: {
    fontSize: 10,
    color: 'rgba(255,255,255,0.8)',
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  metricsCol: {
    flex: 1,
    marginLeft: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(0,0,0,0.18)',
    paddingVertical: 12,
    paddingHorizontal: theme.screen.pad(14),
    borderRadius: theme.radius.lg,
  },
  metricItem: {
    alignItems: 'center',
    flex: 1,
  },
  metricLabel: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.75)',
    fontWeight: '600',
  },
  metricValue: {
    fontSize: 17,
    fontWeight: '800',
    color: theme.colors.white,
    marginTop: 2,
  },
  metricDivider: {
    width: 1,
    backgroundColor: 'rgba(255,255,255,0.2)',
    marginHorizontal: 4,
  },
  thresholdBanner: {
    marginTop: theme.spacing.md,
    paddingTop: theme.spacing.sm,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.2)',
  },
  thresholdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  thresholdText: {
    fontSize: 12,
    color: theme.colors.emerald200,
    fontWeight: '600',
    flex: 1,
  }
});

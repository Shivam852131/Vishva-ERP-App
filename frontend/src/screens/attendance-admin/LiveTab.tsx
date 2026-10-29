import sharedStyles from './sharedStyles';
import React, { useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Users, Radio, CheckCircle2, Eye } from 'lucide-react-native';
import { theme } from '@/src/theme';
import { AsyncView } from '@/src/ui';

export default function LiveTab({ liveData, loading, error, router, onRefresh }: any) {
  const liveClasses = useMemo(() => (Array.isArray(liveData?.active_classes) ? liveData.active_classes : []), [liveData?.active_classes]);

  return (
    <View style={sharedStyles.section}>
      <View style={sharedStyles.sectionHeaderRow}>
        <View>
          <Text style={sharedStyles.sectionTitle}>Real-Time Campus Radar</Text>
          <Text style={sharedStyles.sectionSub}>{liveClasses.length} sessions streaming live check-ins</Text>
        </View>
        <TouchableOpacity onPress={onRefresh} style={styles.refreshBtn} accessibilityLabel="Sync Now" accessibilityRole="button">
          <Text style={styles.refreshText}>Sync Now</Text>
        </TouchableOpacity>
      </View>

      <AsyncView
        loading={loading && !liveClasses.length}
        error={error}
        onRetry={onRefresh}
        empty={!loading && !error && liveClasses.length === 0}
        emptyNode={
          <View style={sharedStyles.emptyCard}>
            <Radio size={32} color={theme.colors.muted} />
            <Text style={sharedStyles.emptyText}>No live classes right now</Text>
            <Text style={sharedStyles.emptySubtext}>Live telemetry activates during ongoing classes.</Text>
          </View>
        }
      >
        {liveClasses.map((cls: any, i: number) => {
          const pct = cls.percentage || 0;
          return (
            <TouchableOpacity
              key={i}
              style={styles.liveDetailCard}
              onPress={() => router.push(`/attendance-live-advanced?sid=${cls.session_id || cls.schedule?.id || cls.id}`)}
             accessibilityLabel={`cls.schedule?.course_name || cls.course_name`} accessibilityRole="button">
              <View style={styles.liveDetailHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.liveDetailCourse} numberOfLines={1}>
                    {cls.schedule?.course_name || cls.course_name}
                  </Text>
                  <Text style={styles.liveDetailSub} numberOfLines={1}>
                    {cls.schedule?.classroom_name} • {cls.schedule?.faculty_name}
                  </Text>
                </View>
                <View style={styles.liveDetailPercent}>
                  <Text style={styles.livePercentValue}>{pct}%</Text>
                </View>
              </View>

              <View style={sharedStyles.progressBar}>
                <View style={[sharedStyles.progressFill, { width: `${Math.min(100, Math.max(0, pct))}%` }]} />
              </View>

              <View style={styles.liveDetailStats}>
                <View style={styles.liveStat}>
                  <CheckCircle2 size={14} color={theme.colors.success} />
                  <Text style={styles.liveStatText}>{cls.checked_in || 0} present</Text>
                </View>
                <View style={styles.liveStat}>
                  <Users size={14} color={theme.colors.muted} />
                  <Text style={styles.liveStatText}>{cls.enrolled || 0} enrolled</Text>
                </View>
                <View style={styles.viewBtn}>
                  <Eye size={13} color={theme.colors.brandPrimary} />
                  <Text style={styles.viewBtnText}>Inspect Live Roster</Text>
                </View>
              </View>
            </TouchableOpacity>
          );
        })}
      </AsyncView>
    </View>
  );
}

const styles = StyleSheet.create({
  refreshBtn: {
    paddingHorizontal: theme.screen.pad(10),
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.brandTertiary,
  },
  refreshText: {
    color: theme.colors.brandPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  liveDetailCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.md),
    marginBottom: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  liveDetailHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  liveDetailCourse: {
    fontSize: 15,
    fontWeight: '800',
    color: theme.colors.text,
  },
  liveDetailSub: {
    fontSize: 12,
    color: theme.colors.muted,
    marginTop: 2,
  },
  liveDetailPercent: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    borderRadius: theme.radius.pill,
    paddingHorizontal: theme.screen.pad(10),
    paddingVertical: 3,
  },
  livePercentValue: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.colors.emerald600,
  },
  liveDetailStats: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginTop: 10,
  },
  liveStat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  liveStatText: {
    fontSize: 12,
    color: theme.colors.muted,
    fontWeight: '600',
  },
  viewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginLeft: 'auto',
  },
  viewBtnText: {
    fontSize: 12,
    color: theme.colors.brandPrimary,
    fontWeight: '700',
  }
});

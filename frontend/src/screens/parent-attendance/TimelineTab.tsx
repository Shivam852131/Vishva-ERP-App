import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet } from 'react-native';
import { Clock, CheckCircle2, XCircle } from 'lucide-react-native';
import { theme } from '@/src/theme';
import { AsyncView } from '@/src/ui';

export default function TimelineTab({
  attData, attError, attLoading, records, refreshAtt,
}: any) {
  return (
            <View style={sharedStyles.tabContent}>
              <Text style={sharedStyles.sectionTitle}>Historical Class Attendance Log</Text>
              <AsyncView
                loading={attLoading && !attData}
                error={attError}
                onRetry={refreshAtt}
                empty={!attLoading && !attError && records.length === 0}
                emptyNode={
                  <View style={sharedStyles.emptyCard}>
                    <Clock size={28} color={theme.colors.muted} />
                    <Text style={sharedStyles.emptyCardTitle}>No Attendance Records</Text>
                    <Text style={sharedStyles.emptyCardSub}>Past attendance sessions will appear here.</Text>
                  </View>
                }
              >
                {records.slice(0, 30).map((r: any, i: any) => {
                  const isPresent = r.status === 'present' || r.status === 'late';
                  return (
                    <View key={r.id || i} style={styles.recordRow}>
                      <View
                        style={[
                          styles.recordIconBox,
                          { backgroundColor: isPresent ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)' },
                        ]}
                      >
                        {isPresent ? (
                          <CheckCircle2 size={16} color={theme.colors.success} />
                        ) : (
                          <XCircle size={16} color={theme.colors.error} />
                        )}
                      </View>
                      <View style={{ flex: 1, marginLeft: 10 }}>
                        <Text style={styles.recordCourse}>{r.courseName || r.course_name || 'Class Lecture'}</Text>
                        <Text style={styles.recordDate}>{r.date}</Text>
                      </View>
                      <View
                        style={[
                          styles.recordStatusBadge,
                          { backgroundColor: isPresent ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)' },
                        ]}
                      >
                        <Text
                          style={[
                            styles.recordStatusText,
                            { color: isPresent ? theme.colors.success : theme.colors.error },
                          ]}
                        >
                          {(r.status || (r.present ? 'present' : 'absent')).toUpperCase()}
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </AsyncView>
            </View>
  );
}

const styles = StyleSheet.create({
  recordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceSecondary,
    padding: theme.screen.pad(theme.spacing.md),
    borderRadius: theme.radius.md,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  recordIconBox: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordCourse: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.text,
  },
  recordDate: {
    fontSize: 12,
    color: theme.colors.muted,
    marginTop: 2,
  },
  recordStatusBadge: {
    paddingHorizontal: theme.screen.pad(8),
    paddingVertical: 3,
    borderRadius: theme.radius.pill,
  },
  recordStatusText: {
    fontSize: 11,
    fontWeight: '700',
  }
});

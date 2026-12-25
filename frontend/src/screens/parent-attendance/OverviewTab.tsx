import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { User, Calendar, CheckCircle2, XCircle, Send, Phone, MessageCircle } from 'lucide-react-native';
import { theme } from '@/src/theme';
import { Card, AsyncView } from '@/src/ui';

export default function OverviewTab({
  attData, attError, attLoading, child, contactFaculty, refreshAtt,
  todayRecords,
}: any) {
  return (
            <View style={sharedStyles.tabContent}>
              {/* Today's Schedule Card */}
              <View style={sharedStyles.sectionHeader}>
                <Text style={sharedStyles.sectionTitle}>Today's Classes</Text>
                <Text style={styles.sectionDate}>
                  {new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
                </Text>
              </View>

              <AsyncView
                loading={attLoading && !attData}
                error={attError}
                onRetry={refreshAtt}
                empty={!attLoading && !attError && todayRecords.length === 0}
                emptyNode={
                  <View style={sharedStyles.emptyCard}>
                    <Calendar size={28} color={theme.colors.muted} />
                    <Text style={sharedStyles.emptyCardTitle}>No Attendance Records Today</Text>
                    <Text style={sharedStyles.emptyCardSub}>
                      Classes in session will automatically log presence here in real-time.
                    </Text>
                  </View>
                }
              >
                {todayRecords.map((r: any, i: any) => {
                  const isPresent = r.status === 'present' || r.status === 'late';
                  return (
                    <View key={r.id || i} style={styles.timelineItem}>
                      <View
                        style={[
                          styles.timelineIndicator,
                          { backgroundColor: isPresent ? theme.colors.success : theme.colors.error },
                        ]}
                      >
                        {isPresent ? (
                          <CheckCircle2 size={16} color={theme.colors.white} />
                        ) : (
                          <XCircle size={16} color={theme.colors.white} />
                        )}
                      </View>
                      <View style={styles.timelineBody}>
                        <Text style={styles.timelineCourse}>{r.courseName || r.course_name || 'Class Session'}</Text>
                        <Text style={styles.timelineStatus}>
                          Status: <Text style={{ color: isPresent ? theme.colors.success : theme.colors.error, fontWeight: '700' }}>
                            {(r.status || (r.present ? 'present' : 'absent')).toUpperCase()}
                          </Text>
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </AsyncView>

              {/* Faculty Advisor Connect */}
              <View style={styles.advisorCard}>
                <View style={styles.advisorHeader}>
                  <View style={styles.advisorAvatar}>
                    <User size={20} color={theme.colors.brandPrimary} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={styles.advisorTitle}>Class Advisor Support</Text>
                    <Text style={styles.advisorSub}>
                      Have concerns about your child's attendance or academic progress?
                    </Text>
                  </View>
                </View>
                <View style={styles.advisorActions}>
                  <Pressable
                    onPress={() => contactFaculty('call')}
                    style={styles.advisorCallBtn}
                    accessibilityLabel="Call Class Advisor"
                   accessibilityRole="button">
                    <Phone size={14} color={theme.colors.brandPrimary} />
                    <Text style={styles.advisorCallBtnText}>Call Advisor</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => contactFaculty('msg')}
                    style={styles.advisorMsgBtn}
                    accessibilityLabel="Message Class Advisor"
                   accessibilityRole="button">
                    <MessageCircle size={14} color={theme.colors.white} />
                    <Text style={styles.advisorMsgBtnText}>Send Message</Text>
                  </Pressable>
                </View>
              </View>
            </View>
  );
}

const styles = StyleSheet.create({
  sectionDate: {
    fontSize: 12,
    color: theme.colors.muted,
    fontWeight: '600',
  },
  timelineItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceSecondary,
    padding: theme.screen.pad(theme.spacing.md),
    borderRadius: theme.radius.lg,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  timelineIndicator: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineBody: {
    flex: 1,
    marginLeft: 12,
  },
  timelineCourse: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.text,
  },
  timelineStatus: {
    fontSize: 12,
    color: theme.colors.muted,
    marginTop: 2,
  },
  advisorCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.lg),
    marginTop: theme.spacing.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  advisorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  advisorAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.brandTertiary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  advisorTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.text,
  },
  advisorSub: {
    fontSize: 12,
    color: theme.colors.muted,
    marginTop: 2,
  },
  advisorActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: theme.spacing.md,
  },
  advisorCallBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: theme.colors.brandTertiary,
    paddingVertical: 10,
    borderRadius: theme.radius.md,
  },
  advisorCallBtnText: {
    color: theme.colors.brandPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  advisorMsgBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: theme.colors.brandPrimary,
    paddingVertical: 10,
    borderRadius: theme.radius.md,
  },
  advisorMsgBtnText: {
    color: theme.colors.white,
    fontSize: 13,
    fontWeight: '700',
  }
});

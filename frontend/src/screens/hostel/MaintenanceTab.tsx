import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { theme } from '@/src/theme';
import { Wrench, CheckCircle2, Plus } from 'lucide-react-native';
import { AsyncView } from '@/src/ui';

export default function MaintenanceTab({
  grievError, grievLoading, grievances, grievancesSafe, handleResolveComplaint, isAdmin,
  refreshGrievances, setShowComplaintModal,
}: any) {
  return (
            <View>
              <View style={sharedStyles.circulationHeaderBar}>
                <View>
                  <Text style={sharedStyles.sectionHeaderTitle}>Facility Repairs & Maintenance</Text>
                  <Text style={sharedStyles.sectionHeaderSub}>
                    {isAdmin ? 'Resolve electrical, plumbing & infrastructure issues' : 'Lodge repair tickets for room or common areas'}
                  </Text>
                </View>

                {!isAdmin && (
                  <Pressable
                    testID="lodge-ticket-btn"
                    onPress={() => setShowComplaintModal(true)}
                    style={sharedStyles.adminIssueBtnSmall}
                   accessibilityLabel="Lodge Ticket" accessibilityRole="button">
                    <Plus size={14} color={theme.colors.white} />
                    <Text style={sharedStyles.adminIssueBtnTextSmall}>Lodge Ticket</Text>
                  </Pressable>
                )}
              </View>

              <AsyncView
                loading={grievLoading && !grievances}
                error={grievError}
                onRetry={refreshGrievances}
                empty={!grievLoading && !grievError && grievancesSafe.length === 0}
                emptyTitle="No Maintenance Tickets"
                emptySub="All facilities in clean working order."
                emptyIcon={<Wrench size={48} color={theme.colors.muted} />}
              >
                <View style={sharedStyles.cardList}>
                  {grievancesSafe.map((g: any) => {
                    const isResolved = g.status === 'resolved' || g.status === 'closed';
                    return (
                      <View key={g.id} style={styles.grievanceCard}>
                        <View style={styles.grievanceCardTop}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.grievanceSubject}>{g.subject}</Text>
                            <Text style={styles.grievanceDesc} numberOfLines={3}>{g.description}</Text>
                            <Text style={styles.grievanceMeta}>Priority: {(g.priority || 'medium').toUpperCase()} • Lodged: {(g.createdAt || g.created_at || '').slice(0, 10)}</Text>
                          </View>

                          <View style={[styles.priorityPill, { backgroundColor: isResolved ? theme.colors.emerald50 : theme.colors.red50 }]}>
                            <Text style={[styles.priorityText, { color: isResolved ? theme.colors.emerald600 : theme.colors.red600 }]}>
                              {g.status.toUpperCase()}
                            </Text>
                          </View>
                        </View>

                        {isAdmin && !isResolved && (
                          <View style={styles.resolveActionRow}>
                            <Pressable
                              testID={`resolve-ticket-${g.id}`}
                              onPress={() => handleResolveComplaint(g)}
                              style={styles.resolveBtn}
                             accessibilityLabel="Mark Resolved" accessibilityRole="button">
                              <CheckCircle2 size={14} color={theme.colors.emerald700} />
                              <Text style={styles.resolveBtnText}>Mark Resolved</Text>
                            </Pressable>
                          </View>
                        )}
                      </View>
                    );
                  })}
                </View>
              </AsyncView>
            </View>
  );
}

const styles = StyleSheet.create({
  grievanceCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.lg),
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadow.xs,
  },
  grievanceCardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  grievanceSubject: { fontSize: 13, fontWeight: '800', color: theme.colors.onSurface },
  grievanceDesc: { fontSize: 12, color: theme.colors.muted, marginTop: 3 },
  grievanceMeta: { fontSize: 10, color: theme.colors.muted, marginTop: 4 },
  priorityPill: { paddingHorizontal: theme.screen.pad(8), paddingVertical: 4, borderRadius: 4 },
  priorityText: { fontSize: 10, fontWeight: '800' },
  resolveActionRow: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: theme.colors.border },
  resolveBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: theme.colors.emerald50, paddingHorizontal: theme.screen.pad(10), paddingVertical: 6, borderRadius: theme.radius.sm },
  resolveBtnText: { color: theme.colors.emerald700, fontSize: 11, fontWeight: '700' }
});

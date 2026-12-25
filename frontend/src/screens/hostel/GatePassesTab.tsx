import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { theme } from '@/src/theme';
import { CheckCircle2, X, DoorOpen, Plus, QrCode } from 'lucide-react-native';
import { AsyncView } from '@/src/ui';

export default function GatePassesTab({
  gateError, gateLoading, gatePasses, gatePassesSafe, handleReviewGatePass, isAdmin,
  isParent, pendingGatePasses, refreshGatePasses, setShowGatePassModal,
}: any) {
  return (
            <View>
              <View style={sharedStyles.circulationHeaderBar}>
                <View>
                  <Text style={sharedStyles.sectionHeaderTitle}>
                    {isAdmin ? 'Campus Gate Pass Desk' : isParent ? "Ward's Gate Pass History" : 'Digital Outing & Gate Passes'}
                  </Text>
                  <Text style={sharedStyles.sectionHeaderSub}>
                    {isAdmin
                      ? `${pendingGatePasses.length} pending request(s) awaiting approval`
                      : 'Request night-out, day outings and campus exit permissions'}
                  </Text>
                </View>

                {!isAdmin && !isParent && (
                  <Pressable
                    testID="request-gate-pass-btn"
                    onPress={() => setShowGatePassModal(true)}
                    style={sharedStyles.adminIssueBtnSmall}
                   accessibilityLabel="Request Pass" accessibilityRole="button">
                    <Plus size={14} color={theme.colors.white} />
                    <Text style={sharedStyles.adminIssueBtnTextSmall}>Request Pass</Text>
                  </Pressable>
                )}
              </View>

              <AsyncView
                loading={gateLoading && !gatePasses}
                error={gateError}
                onRetry={refreshGatePasses}
                empty={!gateLoading && !gateError && gatePassesSafe.length === 0}
                emptyTitle="No Gate Passes Found"
                emptySub="Submitted gate pass requests will be tracked here."
                emptyIcon={<DoorOpen size={48} color={theme.colors.muted} />}
              >
                <View style={sharedStyles.cardList}>
                  {gatePassesSafe.map((gp: any) => {
                    const isPending = gp.status === 'pending';
                    const isApproved = gp.status === 'approved';
                    return (
                      <View key={gp.id} style={styles.gatePassCard}>
                        <View style={styles.gatePassCardTop}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.gatePassReason}>{gp.reason}</Text>
                            <Text style={styles.gatePassStudent}>
                              {isAdmin ? `Student: ${gp.student_name}` : `Destination: ${gp.destination || 'Home'}`}
                            </Text>
                            <Text style={styles.gatePassTime}>
                              Out: {gp.out_time} • Expected Return: {gp.expected_return || 'Same Day'}
                            </Text>
                          </View>

                          <View
                            style={[
                              styles.gpStatusBadge,
                              {
                                backgroundColor: isApproved
                                  ? 'rgba(16, 185, 129, 0.1)'
                                  : isPending
                                  ? 'rgba(245, 158, 11, 0.1)'
                                  : 'rgba(239, 68, 68, 0.1)',
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.gpStatusText,
                                {
                                  color: isApproved ? theme.colors.emerald600 : isPending ? theme.colors.amber600 : theme.colors.red600,
                                },
                              ]}
                            >
                              {gp.status.toUpperCase()}
                            </Text>
                          </View>
                        </View>

                        {/* Admin Action Bar */}
                        {isAdmin && isPending && (
                          <View style={styles.adminGpActionRow}>
                            <Pressable
                              testID={`approve-gp-${gp.id}`}
                              onPress={() => handleReviewGatePass(gp.id, true)}
                              style={styles.approveBtn}
                             accessibilityLabel="Approve & Issue" accessibilityRole="button">
                              <CheckCircle2 size={14} color={theme.colors.white} />
                              <Text style={styles.approveBtnText}>Approve & Issue</Text>
                            </Pressable>

                            <Pressable
                              onPress={() => handleReviewGatePass(gp.id, false)}
                              style={styles.rejectBtn}
                             accessibilityLabel="Decline" accessibilityRole="button">
                              <X size={14} color={theme.colors.red600} />
                              <Text style={styles.rejectBtnText}>Decline</Text>
                            </Pressable>
                          </View>
                        )}

                        {/* Student QR security verification pass */}
                        {!isAdmin && isApproved && (
                          <View style={styles.qrPassBanner}>
                            <QrCode size={16} color={theme.colors.emerald700} />
                            <Text style={styles.qrPassText}>Digital Security Pass Active • Show to Security Guard at Main Gate</Text>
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
  gatePassCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.lg),
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadow.xs,
  },
  gatePassCardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  gatePassReason: { fontSize: 14, fontWeight: '800', color: theme.colors.onSurface },
  gatePassStudent: { fontSize: 12, color: theme.colors.muted, marginTop: 2 },
  gatePassTime: { fontSize: 11, color: theme.colors.muted, marginTop: 2 },
  gpStatusBadge: { paddingHorizontal: theme.screen.pad(8), paddingVertical: 4, borderRadius: theme.radius.pill },
  gpStatusText: { fontSize: 10, fontWeight: '800' },
  adminGpActionRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.colors.border },
  approveBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: theme.colors.emerald600, paddingHorizontal: theme.screen.pad(12), paddingVertical: 6, borderRadius: theme.radius.sm },
  approveBtnText: { color: theme.colors.white, fontSize: 11, fontWeight: '700' },
  rejectBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: theme.colors.red50, paddingHorizontal: theme.screen.pad(10), paddingVertical: 6, borderRadius: theme.radius.sm },
  rejectBtnText: { color: theme.colors.red600, fontSize: 11, fontWeight: '700' },
  qrPassBanner: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: theme.colors.emerald50, paddingHorizontal: theme.screen.pad(10), paddingVertical: 6, borderRadius: theme.radius.sm, marginTop: 10 },
  qrPassText: { fontSize: 11, color: theme.colors.emerald700, fontWeight: '700', flex: 1 }
});

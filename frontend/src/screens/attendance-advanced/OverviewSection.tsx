import { METHOD_META } from './constants';
import QuickActionButton from './QuickActionButton';
import StreakCounter from './StreakCounter';
import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, Pressable, ActivityIndicator, Alert } from 'react-native';
import { router } from '@/src/navigation/router';
import { QrCode, CheckCircle2, MapPin, ScanFace, Radar, Satellite, Clock, Target, Award, AlertCircle } from 'lucide-react-native';
import { theme } from '@/src/theme';
import { StatCard, Skeleton, AsyncView } from '@/src/ui';
import Animated, { FadeIn, SlideInRight } from 'react-native-reanimated';

export default function OverviewSection({
  armAuto, autoArmed, autoStatus, busyId, byCourse, data,
  error, faceEnrolled, gpsCheckin, loading, maxStreak, minutesLeft,
  overallPct, pendingGps, refreshSessions, sessionData, sessions, sessionsError,
  sessionsLoading, setPendingGps, streak, weeklyTrend,
}: any) {
  return (
            <>
              {/* Quick Actions */}
              <Text style={sharedStyles.sectionTitle}>Quick Actions</Text>
              <View style={styles.quickActionsGrid}>
                <QuickActionButton
                  icon={<QrCode size={20} color={theme.colors.brandPrimary} />}
                  label="Scan QR"
                  onPress={() => {
                    if (sessions.length === 0) { Alert.alert('No Active Session', 'No attendance session is currently active. Wait for your faculty to start one.'); return; }
                    router.push(`/scan?sid=${sessions[0]?.id}`);
                  }}
                  color={theme.colors.brandPrimary}
                  badge={sessions.filter((s: any) => s.method === 'qr').length}
                />
                <QuickActionButton
                  icon={<MapPin size={20} color={theme.colors.success} />}
                  label="GPS Check-in"
                  onPress={() => {
                    if (sessions.length === 0) { Alert.alert('No Active Session', 'No attendance session is currently active. Wait for your faculty to start one.'); return; }
                    setPendingGps(sessions[0]);
                  }}
                  color={theme.colors.success}
                />
                <QuickActionButton
                  icon={<ScanFace size={20} color={theme.colors.violet500} />}
                  label="Face ID"
                  onPress={() => {
                    if (sessions.length === 0) { Alert.alert('No Active Session', 'No attendance session is currently active. Wait for your faculty to start one.'); return; }
                    router.push(`/selfie?sid=${sessions[0]?.id}&enrolled=${faceEnrolled ? 1 : 0}`);
                  }}
                  color={theme.colors.violet500}
                />
                <QuickActionButton
                  icon={<Radar size={20} color={theme.colors.warning} />}
                  label="Auto Check-in"
                  onPress={() => {
                    if (sessions.length === 0) { Alert.alert('No Active Session', 'No attendance session is currently active. Wait for your faculty to start one.'); return; }
                    armAuto(sessions[0]);
                  }}
                  color={theme.colors.warning}
                />
              </View>

              {/* Active Sessions */}
              <Text style={sharedStyles.sectionTitle}>Live Sessions</Text>
              <AsyncView
                loading={sessionsLoading && !sessionData}
                error={sessionsError}
                onRetry={refreshSessions}
                empty={!sessionsLoading && !sessionsError && sessions.length === 0}
                loadingNode={<Skeleton height={100} radius={theme.radius.lg} />}
                emptyNode={
                  <View style={styles.emptySession}>
                    <Satellite color={theme.colors.muted} size={24} />
                    <Text style={styles.emptySessionText}>No active sessions right now</Text>
                    <Text style={styles.emptySessionSubtext}>Your faculty starts one when class begins</Text>
                  </View>
                }
              >
                {sessions.map((s: any) => {
                  const M = METHOD_META[s.method] || METHOD_META.qr;
                  const Icon = M.icon;
                  return (
                    <Animated.View key={s.id} entering={SlideInRight} style={styles.sessionCard}>
                      <View style={[styles.sessionAccent, { backgroundColor: M.color }]} />
                      <View style={styles.sessionContent}>
                        <View style={styles.sessionHeader}>
                          <View style={[styles.sessionIcon, { backgroundColor: M.color + '20' }]}>
                            <Icon color={M.color} size={18} />
                          </View>
                          <View style={styles.sessionInfo}>
                            <Text style={styles.sessionName} numberOfLines={1}>{s.course_name}</Text>
                            <Text style={styles.sessionMeta} numberOfLines={1}>
                              {s.faculty_name} · {minutesLeft(s.expires_at)} min left
                            </Text>
                          </View>
                          <View style={[styles.methodBadge, { backgroundColor: M.color + '20' }]}>
                            <Text style={[styles.methodText, { color: M.color }]}>{M.label}</Text>
                          </View>
                        </View>

                        {s.checked_in ? (
                          <View style={styles.checkedInBadge}>
                            <CheckCircle2 color={theme.colors.success} size={16} />
                            <Text style={styles.checkedInText}>Checked in · auto check-out when class ends</Text>
                          </View>
                        ) : pendingGps?.id === s.id ? (
                          <View style={styles.gpsConfirm}>
                            <Text style={styles.gpsConfirmText} numberOfLines={3} ellipsizeMode="tail">
                              We will use your location once to confirm you are inside the classroom zone.
                            </Text>
                            <Pressable onPress={() => gpsCheckin(s)} style={styles.confirmButton} accessibilityLabel="Continue" accessibilityRole="button">
                              <Text style={styles.confirmButtonText}>Continue</Text>
                            </Pressable>
                          </View>
                        ) : (
                          <Pressable
                            disabled={busyId === s.id || (s.method === 'auto' && autoArmed)}
                            onPress={() => {
                              if (s.method === 'qr') router.push(`/scan?sid=${s.id}` as any);
                              else if (s.method === 'face') router.push(`/selfie?sid=${s.id}&enrolled=${faceEnrolled ? 1 : 0}` as any);
                              else if (s.method === 'gps') setPendingGps(s);
                              else armAuto(s);
                            }}
                            style={[styles.checkinButton, { backgroundColor: M.color }]}
                           accessibilityLabel={`s.method === 'auto' && autoArmed ? 'Armed' : M.cta`} accessibilityRole="button">
                            {busyId === s.id ? (
                              <ActivityIndicator color={theme.colors.white} />
                            ) : (
                              <>
                                <Icon color={theme.colors.white} size={16} />
                                <Text style={styles.checkinButtonText}>
                                  {s.method === 'auto' && autoArmed ? 'Armed' : M.cta}
                                </Text>
                              </>
                            )}
                          </Pressable>
                        )}
                      </View>
                    </Animated.View>
                  );
                })}
              </AsyncView>

              {autoArmed && autoStatus && (
                <Animated.View entering={FadeIn} style={styles.autoStatusBanner}>
                  <Radar color={theme.colors.warning} size={16} />
                  <Text style={styles.autoStatusText} numberOfLines={3} ellipsizeMode="tail">{autoStatus}</Text>
                </Animated.View>
              )}

              {/* Streak Counter */}
              <StreakCounter streak={streak} maxStreak={maxStreak} />

              {/* Stats Grid */}
              <Text style={sharedStyles.sectionTitle}>Overview</Text>
              <View style={styles.statsGrid}>
                <StatCard
                  label="Overall"
                  value={`${overallPct}%`}
                  sub={`${byCourse.length} courses`}
                  color={overallPct >= 75 ? theme.colors.success : theme.colors.error}
                  icon={<Target size={20} color={overallPct >= 75 ? theme.colors.success : theme.colors.error} />}
                  trend={weeklyTrend}
                />
                <StatCard
                  label="Sessions"
                  value={`${sessions.length}`}
                  sub="Active now"
                  color={theme.colors.brandPrimary}
                  icon={<Clock size={20} color={theme.colors.brandPrimary} />}
                />
              </View>

              <View style={[styles.statsGrid, { marginTop: 12 }]}>
                <StatCard
                  label="Best Course"
                  value={byCourse.length > 0 ? `${Math.max(...byCourse.map((c: any) => c.percentage))}%` : 'N/A'}
                  sub={byCourse.length > 0 ? byCourse.reduce((best: any, c: any) => c.percentage > best.percentage ? c : best, byCourse[0]).course_name : 'No data'}
                  color={theme.colors.success}
                  icon={<Award size={20} color={theme.colors.success} />}
                />
                <StatCard
                  label="Needs Focus"
                  value={byCourse.length > 0 ? `${Math.min(...byCourse.map((c: any) => c.percentage))}%` : 'N/A'}
                  sub={byCourse.length > 0 ? byCourse.reduce((worst: any, c: any) => c.percentage < worst.percentage ? c : worst, byCourse[0]).course_name : 'No data'}
                  color={theme.colors.warning}
                  icon={<AlertCircle size={20} color={theme.colors.warning} />}
                />
              </View>
            </>
  );
}

const styles = StyleSheet.create({
  quickActionsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  emptySession: { alignItems: 'center', backgroundColor: theme.colors.surfaceSecondary, padding: theme.screen.pad(theme.spacing.xl), borderRadius: theme.radius.lg, borderWidth: 1, borderColor: theme.colors.border },
  emptySessionText: { fontSize: 14, fontWeight: '600', color: theme.colors.onSurface, marginTop: 12 },
  emptySessionSubtext: { fontSize: 12, color: theme.colors.muted, marginTop: 4 },
  sessionCard: { flexDirection: 'row', backgroundColor: theme.colors.surfaceSecondary, borderRadius: theme.radius.lg, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 12, overflow: 'hidden' },
  sessionAccent: { width: 4 },
  sessionContent: { flex: 1, padding: theme.screen.pad(theme.spacing.lg) },
  sessionHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sessionIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  sessionInfo: { flex: 1, minWidth: 0 },
  sessionName: { fontSize: 14, fontWeight: '700', color: theme.colors.onSurface },
  sessionMeta: { fontSize: 11, color: theme.colors.muted, marginTop: 2 },
  methodBadge: { paddingHorizontal: theme.screen.pad(10), paddingVertical: 4, borderRadius: theme.radius.pill },
  methodText: { fontSize: 10, fontWeight: '800' },
  checkedInBadge: { flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: theme.colors.green100, padding: theme.screen.pad(10), borderRadius: theme.radius.md, marginTop: theme.spacing.md },
  checkedInText: { color: theme.colors.brand, fontSize: 12, fontWeight: '700' },
  gpsConfirm: { backgroundColor: theme.colors.surface, padding: theme.screen.pad(theme.spacing.md), borderRadius: theme.radius.md, marginTop: theme.spacing.md },
  gpsConfirmText: { fontSize: 12, color: theme.colors.onSurfaceTertiary, lineHeight: 17 },
  confirmButton: { backgroundColor: theme.colors.brandPrimary, paddingVertical: 10, borderRadius: theme.radius.pill, alignItems: 'center', marginTop: theme.spacing.sm },
  confirmButtonText: { color: theme.colors.white, fontWeight: '700', fontSize: 13 },
  checkinButton: { flexDirection: 'row', gap: 8, paddingVertical: 12, borderRadius: theme.radius.pill, alignItems: 'center', justifyContent: 'center', marginTop: theme.spacing.md },
  checkinButtonText: { color: theme.colors.white, fontWeight: '700', fontSize: 13 },
  autoStatusBanner: { flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: 'rgba(245,158,11,0.1)', borderWidth: 1, borderColor: 'rgba(245,158,11,0.35)', padding: theme.screen.pad(12), borderRadius: theme.radius.md, marginBottom: 6 },
  autoStatusText: { flex: 1, color: theme.colors.warning, fontSize: 12, fontWeight: '600' },
  statsGrid: { flexDirection: 'row', gap: 12 }
});

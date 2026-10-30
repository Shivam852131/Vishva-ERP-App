import { STATUS_TABS } from './constants';
import { range } from './helpers';
import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, ScrollView, Pressable, RefreshControl, Switch } from 'react-native';
import { Plus, X, Users, BookOpen, Pencil, GraduationCap } from 'lucide-react-native';
import { theme } from '@/src/theme';
import { AsyncView, EmptyState, BadgePill, SearchBar, ChipBtn, Card } from '@/src/ui';

export default function TabContent({
  afFaculty, afSession, afSubject, assignments, branchCode, branches,
  busySettings, confirmDeactivate, confirmWithdraw, deactivateAssignment, error, faculty,
  loading, notice, onRefresh, openAssignment, openEnroll, openPromote,
  openSubjectRoster, page, programName, programs, refreshing, reloadAll,
  roster, rosterTotal, sections, sessionName, sessions, setAfFaculty,
  setAfSession, setAfSubject, setFilter, setNotice, setPage, setSfBranch,
  setSfProgram, setSfSection, setSfSem, setSfSession, setSfStatus, setSfYear,
  setSq, settings, sfBranch, sfProgram, sfSection, sfSem,
  sfSession, sfStatus, sfYear, sq, subjects, tab,
  toggleCoTeaching, totalPages, withdraw,
}: any) {
  return (
        <AsyncView loading={loading} error={error} onRetry={reloadAll} empty={false}>
          {tab === 'assignments' ? (
            <>
              {/* College policy: co-teaching */}
              <View style={styles.policyRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.policyTitle}>Allow co-teaching</Text>
                  <Text style={styles.policySub}>Multiple faculty per subject + section</Text>
                </View>
                <Switch
                  testID="co-teaching-toggle"
                  value={!!settings.allowCoTeaching}
                  onValueChange={toggleCoTeaching}
                  disabled={busySettings}
                  trackColor={{ true: theme.colors.brandPrimary, false: theme.colors.border }}
                 accessibilityLabel="Allow co-teaching" accessibilityRole="switch"/>
              </View>

              <View style={styles.filters}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={sharedStyles.chipRow}>
                  <ChipBtn label="All sessions" active={!afSession} onPress={() => setAfSession('')} />
                  {sessions.map((s: any) => (
                    <ChipBtn key={s.id} label={s.name} active={afSession === s.id} onPress={() => setAfSession(s.id)} testID={`assign-filter-session-${s.name}`} />
                  ))}
                </ScrollView>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={sharedStyles.chipRow}>
                  <ChipBtn label="All faculty" active={!afFaculty} onPress={() => setAfFaculty('')} />
                  {faculty.map((f: any) => (
                    <ChipBtn key={f.id} label={f.name} active={afFaculty === f.id} onPress={() => setAfFaculty(f.id)} testID={`assign-filter-faculty-${f.id}`} />
                  ))}
                </ScrollView>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={sharedStyles.chipRow}>
                  <ChipBtn label="All subjects" active={!afSubject} onPress={() => setAfSubject('')} />
                  {subjects.slice(0, 60).map((s: any) => (
                    <ChipBtn key={s.id} label={s.code} active={afSubject === s.id} onPress={() => setAfSubject(s.id)} testID={`assign-filter-subject-${s.code}`} />
                  ))}
                </ScrollView>
              </View>

              <ScrollView
                contentContainerStyle={styles.list}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.brandPrimary} />}
              >
                {notice ? (
                  <Pressable onPress={() => setNotice('')} style={styles.notice} accessibilityLabel={`notice`} accessibilityRole="button">
                    <Text style={styles.noticeTxt}>{notice}</Text>
                    <X size={14} color={theme.colors.muted} />
                  </Pressable>
                ) : null}
                {assignments.length === 0 && (
                  <EmptyState
                    title="No assignments yet"
                    sub="Assign faculty to a subject and section"
                    actionLabel="Assign faculty"
                    onAction={() => openAssignment(null)}
                  />
                )}
                {assignments.map((a: any) => {
                  const prog = programName(a.program_id);
                  const br = branchCode(a.branch_id);
                  const sess = sessionName(a.session_id);
                  return (
                    <Card key={a.id} style={styles.rowCard}>
                      <View style={styles.rowMain}>
                        <View style={styles.codeBadge}>
                          <Text style={styles.codeBadgeTxt}>{a.course_code || '—'}</Text>
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={styles.rowTitle} numberOfLines={2}>{a.course_name || 'Unknown subject'}</Text>
                          <Text style={sharedStyles.meta} numberOfLines={2}>
                            {[sess, prog, br, a.year ? `Year ${a.year}` : null, a.semester ? `Sem ${a.semester}` : null, a.section_name ? `Section ${a.section_name}` : null]
                              .filter(Boolean).join(' · ')}
                          </Text>
                          <Text style={styles.facultyTxt}>{a.faculty_name || 'Unknown faculty'}</Text>
                        </View>
                        <BadgePill label={a.active ? 'Active' : 'Off'} variant={a.active ? 'success' : 'neutral'} size="sm" />
                      </View>
                      <View style={styles.rowActions}>
                        <Pressable testID={`assignment-edit-${a.id}`} onPress={() => openAssignment(a)} style={styles.miniBtn} accessibilityLabel="Edit" accessibilityRole="button">
                          <Pencil size={13} color={theme.colors.muted} />
                          <Text style={[styles.miniTxt, { color: theme.colors.muted }]}>Edit</Text>
                        </Pressable>
                        {a.active && (
                          <Pressable
                            testID={`assignment-deactivate-${a.id}`}
                            onPress={() => deactivateAssignment(a)}
                            style={styles.miniBtn}
                           accessibilityLabel={`(confirmDeactivate === a.id) ? 'Tap again to deactivate' : 'Deactivate'`} accessibilityRole="button">
                            <Text style={[styles.miniTxt, confirmDeactivate === a.id && { color: theme.colors.error }]}>
                              {confirmDeactivate === a.id ? 'Tap again to deactivate' : 'Deactivate'}
                            </Text>
                          </Pressable>
                        )}
                      </View>
                    </Card>
                  );
                })}
              </ScrollView>
            </>
          ) : (
            <>
              <View style={styles.filters}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={sharedStyles.chipRow}>
                  <ChipBtn label="All sessions" active={!sfSession} onPress={() => setFilter(setSfSession, '')} />
                  {sessions.map((s: any) => (
                    <ChipBtn key={s.id} label={s.name} active={sfSession === s.id} onPress={() => setFilter(setSfSession, s.id)} testID={`roster-filter-session-${s.name}`} />
                  ))}
                </ScrollView>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={sharedStyles.chipRow}>
                  <ChipBtn label="All programmes" active={!sfProgram} onPress={() => { setFilter(setSfProgram, ''); setSfBranch(''); setSfSection(''); }} />
                  {programs.map((p: any) => (
                    <ChipBtn key={p.id} label={p.name} active={sfProgram === p.id} onPress={() => { setFilter(setSfProgram, p.id); setSfBranch(''); setSfSection(''); }} testID={`roster-filter-program-${p.code}`} />
                  ))}
                </ScrollView>
                {sfProgram && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={sharedStyles.chipRow}>
                    <ChipBtn label="All branches" active={!sfBranch} onPress={() => { setFilter(setSfBranch, ''); setSfSection(''); }} />
                    {branches.filter((b: any) => b.program_id === sfProgram).map((b: any) => (
                      <ChipBtn key={b.id} label={b.code} active={sfBranch === b.id} onPress={() => { setFilter(setSfBranch, b.id); setSfSection(''); }} />
                    ))}
                  </ScrollView>
                )}
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={sharedStyles.chipRow}>
                  <ChipBtn label="Any year" active={!sfYear} onPress={() => setFilter(setSfYear, '')} />
                  {range(1, programs.find((p: any) => p.id === sfProgram)?.duration_years || 6).map((y: any) => (
                    <ChipBtn key={y} label={`Year ${y}`} active={sfYear === String(y)} onPress={() => setFilter(setSfYear, String(y))} />
                  ))}
                </ScrollView>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={sharedStyles.chipRow}>
                  <ChipBtn label="Any semester" active={!sfSem} onPress={() => setFilter(setSfSem, '')} />
                  {range(1, programs.find((p: any) => p.id === sfProgram)?.total_semesters || 8).map((sm: any) => (
                    <ChipBtn key={sm} label={`Sem ${sm}`} active={sfSem === String(sm)} onPress={() => setFilter(setSfSem, String(sm))} />
                  ))}
                </ScrollView>
                {sfProgram && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={sharedStyles.chipRow}>
                    <ChipBtn label="All sections" active={!sfSection} onPress={() => setFilter(setSfSection, '')} />
                    {sections.filter((s: any) => s.active !== false && s.program_id === sfProgram && (!sfBranch || !s.branch_id || s.branch_id === sfBranch) && (!sfYear || String(s.year) === sfYear)).map((s: any) => (
                      <ChipBtn key={s.id} label={s.name} active={sfSection === s.id} onPress={() => setFilter(setSfSection, s.id)} />
                    ))}
                  </ScrollView>
                )}
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={sharedStyles.chipRow}>
                  {STATUS_TABS.map((st: any) => (
                    <ChipBtn key={st.key} label={st.label} active={sfStatus === st.key} onPress={() => setFilter(setSfStatus, st.key)} testID={`roster-status-${st.key}`} />
                  ))}
                </ScrollView>
                <SearchBar value={sq} onChangeText={(v: string) => setFilter(setSq, v)} placeholder="Search student name or roll number..." />
                <View style={styles.toolbar}>
                  <Pressable testID="roster-enroll" onPress={openEnroll} style={styles.toolBtn} accessibilityLabel="Enroll" accessibilityRole="button">
                    <Plus size={14} color={theme.colors.brandPrimary} />
                    <Text style={styles.toolTxt}>Enroll</Text>
                  </Pressable>
                  <Pressable testID="roster-subjects" onPress={openSubjectRoster} style={styles.toolBtn} accessibilityLabel="Subject roster" accessibilityRole="button">
                    <BookOpen size={14} color={theme.colors.brandPrimary} />
                    <Text style={styles.toolTxt}>Subject roster</Text>
                  </Pressable>
                  <Pressable testID="roster-promote" onPress={openPromote} style={styles.toolBtn} accessibilityLabel="Promote" accessibilityRole="button">
                    <GraduationCap size={14} color={theme.colors.brandPrimary} />
                    <Text style={styles.toolTxt}>Promote</Text>
                  </Pressable>
                </View>
              </View>

              <ScrollView
                contentContainerStyle={styles.list}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.brandPrimary} />}
              >
                {notice ? (
                  <Pressable onPress={() => setNotice('')} style={styles.notice} accessibilityLabel={`notice`} accessibilityRole="button">
                    <Text style={styles.noticeTxt}>{notice}</Text>
                    <X size={14} color={theme.colors.muted} />
                  </Pressable>
                ) : null}
                {roster.length === 0 && (
                  <EmptyState
                    title="No students match"
                    sub="Adjust the filters, or enroll students into this class"
                    actionLabel="Enroll students"
                    onAction={openEnroll}
                  />
                )}
                {roster.map((r: any) => (
                  <Card key={r.id} style={styles.rowCard}>
                    <View style={styles.rowMain}>
                      <View style={[styles.iconBox, { backgroundColor: theme.colors.surfaceTertiary }]}>
                        <Users size={16} color={theme.colors.muted} />
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.rowTitle} numberOfLines={1}>{r.student_name}</Text>
                        <Text style={sharedStyles.meta} numberOfLines={1}>
                          {[r.student_code, r.section_name ? `Section ${r.section_name}` : null, `Year ${r.year}`, `Sem ${r.semester}`]
                            .filter(Boolean).join(' · ')}
                        </Text>
                      </View>
                      <BadgePill
                        label={r.status === 'active' ? 'Active' : r.status === 'promoted' ? 'Promoted' : 'Withdrawn'}
                        variant={r.status === 'active' ? 'success' : r.status === 'promoted' ? 'info' : 'neutral'}
                        size="sm"
                      />
                    </View>
                    {r.status === 'active' && (
                      <View style={styles.rowActions}>
                        <Pressable
                          testID={`withdraw-${r.student_id}`}
                          onPress={() => withdraw(r)}
                          style={styles.miniBtn}
                         accessibilityLabel={`(confirmWithdraw === r.id) ? 'Tap again to withdraw' : 'Withdraw'`} accessibilityRole="button">
                          <Text style={[styles.miniTxt, confirmWithdraw === r.id && { color: theme.colors.error }]}>
                            {confirmWithdraw === r.id ? 'Tap again to withdraw' : 'Withdraw'}
                          </Text>
                        </Pressable>
                      </View>
                    )}
                  </Card>
                ))}

                {rosterTotal > 0 && (
                  <View style={styles.pager}>
                    <Pressable
                      testID="pager-prev"
                      onPress={() => setPage((p: any) => Math.max(1, p - 1))}
                      disabled={page <= 1}
                      style={[styles.pagerBtn, page <= 1 && styles.pagerBtnOff]}
                     accessibilityLabel="‹ Prev" accessibilityRole="button">
                      <Text style={[styles.pagerTxt, page <= 1 && styles.pagerTxtOff]}>‹ Prev</Text>
                    </Pressable>
                    <Text style={styles.pagerInfo}>Page {page} of {totalPages} · {rosterTotal} students</Text>
                    <Pressable
                      testID="pager-next"
                      onPress={() => setPage((p: any) => Math.min(totalPages, p + 1))}
                      disabled={page >= totalPages}
                      style={[styles.pagerBtn, page >= totalPages && styles.pagerBtnOff]}
                     accessibilityLabel="Next ›" accessibilityRole="button">
                      <Text style={[styles.pagerTxt, page >= totalPages && styles.pagerTxtOff]}>Next ›</Text>
                    </Pressable>
                  </View>
                )}
              </ScrollView>
            </>
          )}
        </AsyncView>
  );
}

const styles = StyleSheet.create({
  policyRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: theme.spacing.lg,
    marginTop: 6, padding: theme.screen.pad(theme.spacing.md), borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.border,
  },
  policyTitle: { color: theme.colors.onSurface, fontWeight: '700', fontSize: 13 },
  policySub: { color: theme.colors.muted, fontSize: 11, marginTop: 1 },
  filters: { paddingHorizontal: theme.screen.pad(theme.spacing.lg), gap: 6, paddingBottom: 4 },
  list: { padding: theme.screen.pad(theme.spacing.lg), gap: 10, paddingBottom: 120 },
  notice: {
    flexDirection: 'row', alignItems: 'center', gap: 8, padding: theme.screen.pad(12), borderRadius: theme.radius.md,
    backgroundColor: theme.colors.brandTertiary, borderWidth: 1, borderColor: theme.colors.brandPrimary,
  },
  noticeTxt: { flex: 1, color: theme.colors.onSurface, fontSize: 12, fontWeight: '600' },
  rowCard: { padding: theme.screen.pad(theme.spacing.md) },
  rowMain: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  codeBadge: {
    paddingHorizontal: theme.screen.pad(8), paddingVertical: 6, borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.surfaceTertiary, borderWidth: 1, borderColor: theme.colors.border,
  },
  codeBadgeTxt: { fontSize: 11, fontWeight: '800', color: theme.colors.onSurfaceTertiary, letterSpacing: 0.3 },
  rowTitle: { color: theme.colors.onSurface, fontWeight: '700', fontSize: 14 },
  facultyTxt: { color: theme.colors.brand, fontSize: 12, fontWeight: '700', marginTop: 3 },
  rowActions: { flexDirection: 'row', gap: 14, marginTop: 10, marginLeft: 48 },
  miniBtn: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  miniTxt: { fontSize: 12, fontWeight: '700', color: theme.colors.muted },
  toolbar: { flexDirection: 'row', gap: 8, marginTop: 4, marginBottom: 2, flexWrap: 'wrap' },
  toolBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: theme.screen.pad(12), paddingVertical: 8,
    borderRadius: theme.radius.pill, backgroundColor: theme.colors.brandTertiary,
    borderWidth: 1, borderColor: theme.colors.brandPrimary,
  },
  toolTxt: { fontSize: 12, fontWeight: '700', color: theme.colors.brand },
  iconBox: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14, marginTop: 8 },
  pagerBtn: { paddingHorizontal: theme.screen.pad(14), paddingVertical: 8, borderRadius: theme.radius.pill, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.border },
  pagerBtnOff: { opacity: 0.4 },
  pagerTxt: { fontSize: 13, fontWeight: '700', color: theme.colors.onSurface },
  pagerTxtOff: { color: theme.colors.muted },
  pagerInfo: { fontSize: 12, color: theme.colors.muted, fontWeight: '600' }
});

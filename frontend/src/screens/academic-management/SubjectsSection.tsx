import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, ScrollView, Pressable, RefreshControl } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { theme } from '@/src/theme';
import { EmptyState, BadgePill, SearchBar, ChipBtn, Card } from '@/src/ui';

export default function SubjectsSection({
  branches, fBranch, fProgram, fSem, fSession, fYear,
  onRefresh, openSubject, programs, q, refreshing, semOptions,
  sessions, setFBranch, setFProgram, setFSem, setFSession, setFYear,
  setQ, subjects, toggleSubjectActive, yearOptions,
}: any) {
  return (
            <>
              <View style={styles.filters}>
                <SearchBar value={q} onChangeText={setQ} placeholder="Search subject name or code..." testID="subject-search" />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={sharedStyles.chipRow}>
                  <ChipBtn label="All sessions" active={!fSession} onPress={() => setFSession('')} testID="filter-session-all" />
                  {sessions.map((s: any) => (
                    <ChipBtn key={s.id} label={s.name} active={fSession === s.id} onPress={() => setFSession(s.id)} testID={`filter-session-${s.name}`} />
                  ))}
                </ScrollView>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={sharedStyles.chipRow}>
                  <ChipBtn label="All programmes" active={!fProgram} onPress={() => { setFProgram(''); setFBranch(''); }} testID="filter-program-all" />
                  {programs.map((p: any) => (
                    <ChipBtn key={p.id} label={p.name} active={fProgram === p.id} onPress={() => { setFProgram(p.id); setFBranch(''); }} testID={`filter-program-${p.code}`} />
                  ))}
                </ScrollView>
                {fProgram && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={sharedStyles.chipRow}>
                    <ChipBtn label="All branches" active={!fBranch} onPress={() => setFBranch('')} />
                    {branches.filter((b: any) => b.program_id === fProgram).map((b: any) => (
                      <ChipBtn key={b.id} label={b.code} active={fBranch === b.id} onPress={() => setFBranch(b.id)} />
                    ))}
                  </ScrollView>
                )}
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={sharedStyles.chipRow}>
                  <ChipBtn label="Any year" active={!fYear} onPress={() => setFYear('')} />
                  {yearOptions.map((y: any) => (
                    <ChipBtn key={y} label={`Y${y}`} active={fYear === String(y)} onPress={() => setFYear(String(y))} />
                  ))}
                </ScrollView>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={sharedStyles.chipRow}>
                  <ChipBtn label="Any semester" active={!fSem} onPress={() => setFSem('')} />
                  {semOptions.map((sm: any) => (
                    <ChipBtn key={sm} label={`Sem ${sm}`} active={fSem === String(sm)} onPress={() => setFSem(String(sm))} />
                  ))}
                </ScrollView>
              </View>

              <ScrollView
                contentContainerStyle={sharedStyles.list}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.brandPrimary} />}
              >
                {subjects.length === 0 && (
                  <EmptyState
                    title="No subjects match"
                    sub="Adjust the filters or add a subject for this semester"
                    actionLabel="Add subject"
                    onAction={() => openSubject(null)}
                  />
                )}
                {subjects.map((s: any) => (
                  <Pressable key={s.id} testID={`subject-${s.code}`} onPress={() => openSubject(s)} accessibilityLabel={`s.code`} accessibilityRole="button">
                    <Card style={sharedStyles.rowCard}>
                      <View style={sharedStyles.rowMain}>
                        <View style={sharedStyles.codeBadge}><Text style={sharedStyles.codeBadgeTxt}>{s.code}</Text></View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={sharedStyles.rowTitle} numberOfLines={2}>{s.name}</Text>
                          <Text style={sharedStyles.meta} numberOfLines={1}>
                            {s.year ? `Year ${s.year} · Sem ${s.semester}` : 'Legacy subject'} · {s.subject_type}
                            {s.credits != null ? ` · ${s.credits} credits` : ''}
                          </Text>
                        </View>
                        <BadgePill
                          label={s.active ? 'Active' : 'Inactive'}
                          variant={s.active ? 'success' : 'neutral'}
                          size="sm"
                        />
                        <Pressable testID={`subject-toggle-${s.code}`} onPress={() => toggleSubjectActive(s)} hitSlop={8} accessibilityLabel="Toggle subject status" accessibilityRole="button">
                          <ChevronRight size={16} color={theme.colors.muted} />
                        </Pressable>
                      </View>
                    </Card>
                  </Pressable>
                ))}
              </ScrollView>
            </>
  );
}

const styles = StyleSheet.create({
  filters: { paddingHorizontal: theme.screen.pad(theme.spacing.lg), gap: 8, paddingBottom: 4 }
});

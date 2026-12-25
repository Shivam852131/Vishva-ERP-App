import { range } from './helpers';
import SectionHeader from './SectionHeader';
import sharedStyles from './sharedStyles';
import { View, Text, ScrollView, Pressable, RefreshControl } from 'react-native';
import { GraduationCap, Pencil, ChevronRight, Users } from 'lucide-react-native';
import { theme } from '@/src/theme';
import { EmptyState, BadgePill, ChipBtn, Card } from '@/src/ui';

export default function ProgramsSection({
  activeProgram, branchName, branches, onRefresh, openBranch, openProgram,
  openSection, programBranches, programSections, programs, refreshing, secYear,
  sections, setSecYear, setSelProgram, toggleBranchActive, toggleProgramActive, toggleSectionActive,
}: any) {
  return (
            <ScrollView
              contentContainerStyle={sharedStyles.list}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.brandPrimary} />}
            >
              {programs.length === 0 ? (
                <EmptyState
                  title="No programmes yet"
                  sub="Add B.Tech, BCA, MBA or any programme your college offers"
                  actionLabel="Add programme"
                  onAction={() => openProgram(null)}
                />
              ) : (
                <>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={sharedStyles.chipRow}>
                    {programs.map((p: any) => (
                      <ChipBtn
                        key={p.id}
                        testID={`program-chip-${p.code}`}
                        label={`${p.code} · ${p.name}`}
                        active={activeProgram?.id === p.id}
                        onPress={() => setSelProgram(p.id)}
                      />
                    ))}
                  </ScrollView>

                  {activeProgram && (
                    <Card style={sharedStyles.rowCard}>
                      <View style={sharedStyles.rowMain}>
                        <View style={[sharedStyles.iconBox, { backgroundColor: theme.colors.brandTertiary }]}>
                          <GraduationCap size={18} color={theme.colors.brandPrimary} />
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={sharedStyles.rowTitle} numberOfLines={1}>{activeProgram.name}</Text>
                          <Text style={sharedStyles.meta} numberOfLines={1}>
                            {activeProgram.code} · {activeProgram.duration_years} years · {activeProgram.total_semesters} semesters
                          </Text>
                        </View>
                        <BadgePill label={activeProgram.active ? 'Active' : 'Inactive'} variant={activeProgram.active ? 'success' : 'neutral'} size="sm" />
                      </View>
                      <View style={sharedStyles.rowActions}>
                        <Pressable testID="program-edit" onPress={() => openProgram(activeProgram)} style={sharedStyles.miniBtn} accessibilityLabel="Edit" accessibilityRole="button">
                          <Pencil size={13} color={theme.colors.muted} />
                          <Text style={[sharedStyles.miniTxt, { color: theme.colors.muted }]}>Edit</Text>
                        </Pressable>
                        <Pressable testID="program-toggle" onPress={() => toggleProgramActive(activeProgram)} style={sharedStyles.miniBtn} accessibilityLabel={`(activeProgram.active) ? 'Deactivate' : 'Reactivate'`} accessibilityRole="button">
                          <Text style={sharedStyles.miniTxt}>{activeProgram.active ? 'Deactivate' : 'Reactivate'}</Text>
                        </Pressable>
                      </View>
                    </Card>
                  )}

                  <SectionHeader
                    title={`Branches${activeProgram ? ` · ${activeProgram.name}` : ''}`}
                    actionLabel="Add branch"
                    onAction={() => openBranch(null)}
                  />
                  {programBranches.length === 0 && (
                    <Text style={sharedStyles.hint}>No branches yet. Add CSE, IT, ECE… for this programme.</Text>
                  )}
                  {programBranches.map((b: any) => (
                    <Card key={b.id} style={sharedStyles.rowCard}>
                      <View style={sharedStyles.rowMain}>
                        <View style={sharedStyles.codeBadge}><Text style={sharedStyles.codeBadgeTxt}>{b.code}</Text></View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={sharedStyles.rowTitle} numberOfLines={2}>{b.name}</Text>
                        </View>
                        <BadgePill label={b.active ? 'Active' : 'Off'} variant={b.active ? 'success' : 'neutral'} size="sm" />
                        <Pressable testID={`branch-edit-${b.code}`} onPress={() => openBranch(b)} hitSlop={8} accessibilityLabel="Edit branch" accessibilityRole="button">
                          <Pencil size={16} color={theme.colors.muted} />
                        </Pressable>
                        <Pressable testID={`branch-toggle-${b.code}`} onPress={() => toggleBranchActive(b)} hitSlop={8} accessibilityLabel="Toggle branch status" accessibilityRole="button">
                          <ChevronRight size={16} color={theme.colors.muted} />
                        </Pressable>
                      </View>
                    </Card>
                  ))}

                  <SectionHeader
                    title="Sections"
                    actionLabel="Add section"
                    onAction={() => openSection(null)}
                  />
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={sharedStyles.chipRow}>
                    <ChipBtn label="All years" active={!secYear} onPress={() => setSecYear('')} />
                    {range(1, activeProgram?.duration_years || 3).map((y: any) => (
                      <ChipBtn
                        key={y}
                        label={`Year ${y}`}
                        active={secYear === String(y)}
                        onPress={() => setSecYear(String(y))}
                      />
                    ))}
                  </ScrollView>
                  {programSections.length === 0 && (
                    <Text style={sharedStyles.hint}>No sections for this filter yet.</Text>
                  )}
                  {programSections.map((s: any) => (
                    <Card key={s.id} style={sharedStyles.rowCard}>
                      <View style={sharedStyles.rowMain}>
                        <View style={[sharedStyles.iconBox, { backgroundColor: theme.colors.surfaceTertiary }]}>
                          <Users size={16} color={theme.colors.muted} />
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={sharedStyles.rowTitle}>Section {s.name}</Text>
                          <Text style={sharedStyles.meta}>Year {s.year} · {branchName(s.branch_id)}</Text>
                        </View>
                        <BadgePill label={s.active ? 'Active' : 'Off'} variant={s.active ? 'success' : 'neutral'} size="sm" />
                        <Pressable testID={`section-edit-${s.name}`} onPress={() => openSection(s)} hitSlop={8} accessibilityLabel="Edit section" accessibilityRole="button">
                          <Pencil size={16} color={theme.colors.muted} />
                        </Pressable>
                        <Pressable testID={`section-toggle-${s.name}`} onPress={() => toggleSectionActive(s)} hitSlop={8} accessibilityLabel="Toggle section status" accessibilityRole="button">
                          <ChevronRight size={16} color={theme.colors.muted} />
                        </Pressable>
                      </View>
                    </Card>
                  ))}
                </>
              )}
            </ScrollView>
  );
}

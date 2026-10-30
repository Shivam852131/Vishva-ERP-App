import sharedStyles from './sharedStyles';
import { View, Text, ScrollView, Pressable, ActivityIndicator, TextInput, Modal, KeyboardAvoidingView, Platform } from 'react-native';
import { X } from 'lucide-react-native';
import { theme } from '@/src/theme';
import { ChipBtn } from '@/src/ui';

export default function AssignmentSheet({
  aEdit, aErr, aSheet, af2, branches, busy,
  faculty, programs, saveAssignment, sessions, setASheet, setAf2,
  sheetProgram, sheetSections, sheetSubjects, subjects,
}: any) {
  return (
        <Modal visible={aSheet} transparent animationType="slide" onRequestClose={() => setASheet(false)}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={sharedStyles.backdrop}>
            <View style={sharedStyles.sheet}>
              <View style={sharedStyles.sheetHeader}>
                <Text style={sharedStyles.sheetTitle}>{aEdit ? 'Edit Assignment' : 'Assign Faculty'}</Text>
                <Pressable testID="assignment-close" onPress={() => setASheet(false)} hitSlop={10} accessibilityLabel="Close" accessibilityRole="button">
                  <X color={theme.colors.muted} size={22} />
                </Pressable>
              </View>
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                {!aEdit && (
                  <>
                    <Text style={sharedStyles.label}>Academic session</Text>
                    <View style={sharedStyles.chipRow}>
                      {sessions.map((s: any) => (
                        <ChipBtn key={s.id} label={s.name} active={af2.session_id === s.id} onPress={() => setAf2((p: any) => ({ ...p, session_id: s.id }))} testID={`assign-session-${s.name}`} />
                      ))}
                      {sessions.length === 0 && <Text style={sharedStyles.hint}>Create a session in Academic Structure first.</Text>}
                    </View>

                    <Text style={sharedStyles.label}>Programme</Text>
                    <View style={sharedStyles.chipRow}>
                      {programs.map((p: any) => (
                        <ChipBtn key={p.id} label={p.name} active={af2.program_id === p.id} onPress={() => setAf2((prev: any) => ({ ...prev, program_id: p.id, branch_id: '', course_id: '', section_id: '' }))} testID={`assign-program-${p.code}`} />
                      ))}
                    </View>

                    {sheetProgram && (
                      <>
                        <Text style={sharedStyles.label}>Branch (optional)</Text>
                        <View style={sharedStyles.chipRow}>
                          <ChipBtn label="All branches" active={!af2.branch_id} onPress={() => setAf2((p: any) => ({ ...p, branch_id: '', course_id: '', section_id: '' }))} />
                          {branches.filter((b: any) => b.program_id === af2.program_id).map((b: any) => (
                            <ChipBtn key={b.id} label={b.code} active={af2.branch_id === b.id} onPress={() => setAf2((p: any) => ({ ...p, branch_id: b.id, course_id: '', section_id: '' }))} testID={`assign-branch-${b.code}`} />
                          ))}
                        </View>

                        <View style={{ flexDirection: 'row', gap: 10 }}>
                          <View style={{ flex: 1 }}>
                            <Text style={sharedStyles.label}>Year</Text>
                            <TextInput
                              testID="assign-year"
                              value={af2.year}
                              onChangeText={(v: any) => setAf2((p: any) => ({ ...p, year: v, course_id: '', section_id: '' }))}
                              keyboardType="number-pad"
                              placeholder="2"
                              placeholderTextColor={theme.colors.muted}
                              style={sharedStyles.input}
                            />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={sharedStyles.label}>Semester</Text>
                            <TextInput
                              testID="assign-semester"
                              value={af2.semester}
                              onChangeText={(v: any) => setAf2((p: any) => ({ ...p, semester: v, course_id: '', section_id: '' }))}
                              keyboardType="number-pad"
                              placeholder="3"
                              placeholderTextColor={theme.colors.muted}
                              style={sharedStyles.input}
                            />
                          </View>
                        </View>
                      </>
                    )}

                    <Text style={sharedStyles.label}>Subject</Text>
                    <View style={sharedStyles.chipRow}>
                      {sheetSubjects.slice(0, 80).map((s: any) => (
                        <ChipBtn key={s.id} label={`${s.code} · ${s.name}`} active={af2.course_id === s.id} onPress={() => setAf2((p: any) => ({ ...p, course_id: s.id }))} testID={`assign-subject-${s.code}`} />
                      ))}
                      {sheetSubjects.length === 0 && <Text style={sharedStyles.hint}>No active subjects match — add one in Academic Structure.</Text>}
                    </View>
                  </>
                )}

                <Text style={sharedStyles.label}>Faculty</Text>
                <View style={sharedStyles.chipRow}>
                  {faculty.map((f: any) => (
                    <ChipBtn key={f.id} label={f.name} active={af2.faculty_id === f.id} onPress={() => setAf2((p: any) => ({ ...p, faculty_id: f.id }))} testID={`assign-faculty-${f.id}`} />
                  ))}
                  {faculty.length === 0 && <Text style={sharedStyles.hint}>No faculty accounts yet.</Text>}
                </View>

                <Text style={sharedStyles.label}>Section (optional)</Text>
                <View style={sharedStyles.chipRow}>
                  <ChipBtn label="No section" active={!af2.section_id} onPress={() => setAf2((p: any) => ({ ...p, section_id: '' }))} />
                  {sheetSections.map((s: any) => (
                    <ChipBtn key={s.id} label={s.name} active={af2.section_id === s.id} onPress={() => setAf2((p: any) => ({ ...p, section_id: s.id }))} testID={`assign-section-${s.name}`} />
                  ))}
                </View>

                {aErr ? <Text style={sharedStyles.err}>{aErr}</Text> : null}
                <Pressable testID="assignment-save" onPress={saveAssignment} disabled={busy} style={sharedStyles.cta} accessibilityLabel={`(aEdit) ? 'Save Changes' : 'Assign Faculty'`} accessibilityRole="button">
                  {busy ? <ActivityIndicator color={theme.colors.onBrandPrimary} /> : <Text style={sharedStyles.ctaTxt}>{aEdit ? 'Save Changes' : 'Assign Faculty'}</Text>}
                </Pressable>
                <View style={{ height: 24 }} />
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>
  );
}

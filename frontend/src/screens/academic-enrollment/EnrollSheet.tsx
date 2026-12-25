import sharedStyles from './sharedStyles';
import { View, Text, ScrollView, Pressable, ActivityIndicator, TextInput, Modal, KeyboardAvoidingView, Platform } from 'react-native';
import { X } from 'lucide-react-native';
import { theme } from '@/src/theme';
import { SearchBar, ChipBtn } from '@/src/ui';

export default function EnrollSheet({
  allStudents, busy, eErr, eSel, eSheet, ef,
  enrollSheetSections, eq, filteredStudents, programs, saveEnroll, sessions,
  setESel, setESheet, setEf, setEq,
}: any) {
  return (
        <Modal visible={eSheet} transparent animationType="slide" onRequestClose={() => setESheet(false)}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={sharedStyles.backdrop}>
            <View style={sharedStyles.sheet}>
              <View style={sharedStyles.sheetHeader}>
                <Text style={sharedStyles.sheetTitle}>Enroll Students</Text>
                <Pressable testID="enroll-close" onPress={() => setESheet(false)} hitSlop={10} accessibilityLabel="Close" accessibilityRole="button">
                  <X color={theme.colors.muted} size={22} />
                </Pressable>
              </View>
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <Text style={sharedStyles.label}>Academic session</Text>
                <View style={sharedStyles.chipRow}>
                  {sessions.map((s: any) => (
                    <ChipBtn key={s.id} label={s.name} active={ef.session_id === s.id} onPress={() => setEf((p: any) => ({ ...p, session_id: s.id }))} testID={`enroll-session-${s.name}`} />
                  ))}
                </View>

                <Text style={sharedStyles.label}>Programme</Text>
                <View style={sharedStyles.chipRow}>
                  {programs.map((p: any) => (
                    <ChipBtn key={p.id} label={p.name} active={ef.program_id === p.id} onPress={() => setEf((prev: any) => ({ ...prev, program_id: p.id, branch_id: '', section_id: '' }))} testID={`enroll-program-${p.code}`} />
                  ))}
                  {programs.length === 0 && <Text style={sharedStyles.hint}>Create a programme in Academic Structure first.</Text>}
                </View>

                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={sharedStyles.label}>Year</Text>
                    <TextInput
                      testID="enroll-year"
                      value={ef.year}
                      onChangeText={(v: any) => setEf((p: any) => ({ ...p, year: v }))}
                      keyboardType="number-pad"
                      placeholder="1"
                      placeholderTextColor={theme.colors.muted}
                      style={sharedStyles.input}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={sharedStyles.label}>Semester</Text>
                    <TextInput
                      testID="enroll-semester"
                      value={ef.semester}
                      onChangeText={(v: any) => setEf((p: any) => ({ ...p, semester: v }))}
                      keyboardType="number-pad"
                      placeholder="1"
                      placeholderTextColor={theme.colors.muted}
                      style={sharedStyles.input}
                    />
                  </View>
                </View>

                <Text style={sharedStyles.label}>Section (optional)</Text>
                <View style={sharedStyles.chipRow}>
                  <ChipBtn label="No section" active={!ef.section_id} onPress={() => setEf((p: any) => ({ ...p, section_id: '' }))} />
                  {enrollSheetSections.map((s: any) => (
                    <ChipBtn key={s.id} label={s.name} active={ef.section_id === s.id} onPress={() => setEf((p: any) => ({ ...p, section_id: s.id }))} testID={`enroll-section-${s.name}`} />
                  ))}
                </View>

                <Text style={sharedStyles.label}>Students ({eSel.length} selected)</Text>
                <SearchBar value={eq} onChangeText={setEq} placeholder="Search students..." />
                <View style={sharedStyles.chipRow}>
                  <ChipBtn label="Select all shown" active={false} onPress={() => setESel((prev: any) => [...new Set([...prev, ...filteredStudents.map((s: any) => s.id)])])} testID="enroll-select-all" />
                  <ChipBtn label="Clear" active={false} onPress={() => setESel([])} />
                </View>
                <View style={sharedStyles.chipRow}>
                  {filteredStudents.slice(0, 200).map((s: any) => {
                    const on = eSel.includes(s.id);
                    return (
                      <ChipBtn
                        key={s.id}
                        label={s.studentCode ? `${s.name} (${s.studentCode})` : s.name}
                        active={on}
                        onPress={() => setESel((prev: any) => (on ? prev.filter((x: any) => x !== s.id) : [...prev, s.id]))}
                        testID={`enroll-student-${s.id}`}
                      />
                    );
                  })}
                  {allStudents.length === 0 && <Text style={sharedStyles.hint}>No student accounts found in this college.</Text>}
                </View>

                {eErr ? <Text style={sharedStyles.err}>{eErr}</Text> : null}
                <Pressable testID="enroll-save" onPress={saveEnroll} disabled={busy} style={sharedStyles.cta} accessibilityLabel="Enroll" accessibilityRole="button">
                  {busy ? <ActivityIndicator color={theme.colors.onBrandPrimary} /> : <Text style={sharedStyles.ctaTxt}>Enroll {eSel.length || ''} Student{eSel.length === 1 ? '' : 's'}</Text>}
                </Pressable>
                <View style={{ height: 24 }} />
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>
  );
}

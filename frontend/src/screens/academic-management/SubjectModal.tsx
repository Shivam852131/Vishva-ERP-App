import { SUBJECT_TYPES } from './constants';
import sharedStyles from './sharedStyles';
import { View, Text, ScrollView, Pressable, ActivityIndicator, TextInput, Modal, KeyboardAvoidingView, Platform } from 'react-native';
import { X } from 'lucide-react-native';
import { theme } from '@/src/theme';
import { ChipBtn } from '@/src/ui';

export default function SubjectModal({
  branches, busy, jEdit, jErr, jModal, jf,
  programs, saveSubject, sessions, setJModal, setJf,
}: any) {
  return (
        <Modal visible={jModal} transparent animationType="slide" onRequestClose={() => setJModal(false)}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={sharedStyles.backdrop}>
            <View style={sharedStyles.sheet}>
              <View style={sharedStyles.sheetHeader}>
                <Text style={sharedStyles.sheetTitle}>{jEdit ? 'Edit Subject' : 'Add Subject'}</Text>
                <Pressable testID="subject-close" onPress={() => setJModal(false)} hitSlop={10} accessibilityLabel="Close" accessibilityRole="button">
                  <X color={theme.colors.muted} size={22} />
                </Pressable>
              </View>
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={sharedStyles.label}>Subject code</Text>
                    <TextInput
                      testID="subject-code"
                      value={jf.code}
                      onChangeText={(v: any) => setJf((p: any) => ({ ...p, code: v }))}
                      placeholder="CS301"
                      autoCapitalize="characters"
                      placeholderTextColor={theme.colors.muted}
                      style={sharedStyles.input}
                    />
                  </View>
                  <View style={{ width: 90 }}>
                    <Text style={sharedStyles.label}>Credits</Text>
                    <TextInput
                      testID="subject-credits"
                      value={jf.credits}
                      onChangeText={(v: any) => setJf((p: any) => ({ ...p, credits: v }))}
                      keyboardType="number-pad"
                      placeholder="4"
                      placeholderTextColor={theme.colors.muted}
                      style={sharedStyles.input}
                    />
                  </View>
                </View>
                <Text style={sharedStyles.label}>Subject name</Text>
                <TextInput
                  testID="subject-name"
                  value={jf.name}
                  onChangeText={(v: any) => setJf((p: any) => ({ ...p, name: v }))}
                  placeholder="Database Management Systems"
                  placeholderTextColor={theme.colors.muted}
                  style={sharedStyles.input}
                />

                <Text style={sharedStyles.label}>Programme</Text>
                <View style={sharedStyles.chipRow}>
                  {programs.map((p: any) => (
                    <ChipBtn
                      key={p.id}
                      label={p.name}
                      active={jf.program_id === p.id}
                      onPress={() => setJf((prev: any) => ({ ...prev, program_id: p.id, branch_id: '' }))}
                      testID={`subject-program-${p.code}`}
                    />
                  ))}
                  {programs.length === 0 && <Text style={sharedStyles.hint}>Create a programme first.</Text>}
                </View>

                <Text style={sharedStyles.label}>Branch (optional)</Text>
                <View style={sharedStyles.chipRow}>
                  <ChipBtn label="All branches" active={!jf.branch_id} onPress={() => setJf((p: any) => ({ ...p, branch_id: '' }))} />
                  {branches.filter((b: any) => b.program_id === jf.program_id).map((b: any) => (
                    <ChipBtn
                      key={b.id}
                      label={b.code}
                      active={jf.branch_id === b.id}
                      onPress={() => setJf((p: any) => ({ ...p, branch_id: b.id }))}
                      testID={`subject-branch-${b.code}`}
                    />
                  ))}
                </View>

                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={sharedStyles.label}>Academic year</Text>
                    <TextInput
                      testID="subject-year"
                      value={jf.year}
                      onChangeText={(v: any) => setJf((p: any) => ({ ...p, year: v }))}
                      keyboardType="number-pad"
                      placeholder="2"
                      placeholderTextColor={theme.colors.muted}
                      style={sharedStyles.input}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={sharedStyles.label}>Semester</Text>
                    <TextInput
                      testID="subject-semester"
                      value={jf.semester}
                      onChangeText={(v: any) => setJf((p: any) => ({ ...p, semester: v }))}
                      keyboardType="number-pad"
                      placeholder="3"
                      placeholderTextColor={theme.colors.muted}
                      style={sharedStyles.input}
                    />
                  </View>
                </View>

                <Text style={sharedStyles.label}>Subject type</Text>
                <View style={sharedStyles.chipRow}>
                  {SUBJECT_TYPES.map((t: any) => (
                    <ChipBtn
                      key={t}
                      label={t[0].toUpperCase() + t.slice(1)}
                      active={jf.subject_type === t}
                      onPress={() => setJf((p: any) => ({ ...p, subject_type: t }))}
                      testID={`subject-type-${t}`}
                    />
                  ))}
                </View>

                <Text style={sharedStyles.label}>Academic sessions (empty = current session)</Text>
                <View style={sharedStyles.chipRow}>
                  {sessions.map((s: any) => {
                    const on = jf.session_ids.includes(s.id);
                    return (
                      <ChipBtn
                        key={s.id}
                        label={s.name}
                        active={on}
                        onPress={() => setJf((p: any) => ({
                          ...p,
                          session_ids: on ? p.session_ids.filter((x: any) => x !== s.id) : [...p.session_ids, s.id],
                        }))}
                        testID={`subject-session-${s.name}`}
                      />
                    );
                  })}
                </View>

                {jErr ? <Text style={sharedStyles.err}>{jErr}</Text> : null}
                <Pressable testID="subject-save" onPress={saveSubject} disabled={busy} style={sharedStyles.cta} accessibilityLabel={`(jEdit) ? 'Save Changes' : 'Create Subject'`} accessibilityRole="button">
                  {busy ? <ActivityIndicator color={theme.colors.onBrandPrimary} /> : <Text style={sharedStyles.ctaTxt}>{jEdit ? 'Save Changes' : 'Create Subject'}</Text>}
                </Pressable>
                <View style={{ height: 24 }} />
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>
  );
}

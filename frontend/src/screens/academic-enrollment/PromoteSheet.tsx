import sharedStyles from './sharedStyles';
import { View, Text, ScrollView, Pressable, ActivityIndicator, TextInput, Modal, KeyboardAvoidingView, Platform } from 'react-native';
import { X } from 'lucide-react-native';
import { theme } from '@/src/theme';
import { ChipBtn } from '@/src/ui';

export default function PromoteSheet({
  busy, pErr, pSel, pSheet, page, pf,
  promoteSections, roster, savePromote, setPSel, setPSheet, setPf,
}: any) {
  return (
        <Modal visible={pSheet} transparent animationType="slide" onRequestClose={() => setPSheet(false)}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={sharedStyles.backdrop}>
            <View style={sharedStyles.sheet}>
              <View style={sharedStyles.sheetHeader}>
                <Text style={sharedStyles.sheetTitle}>Promote Students</Text>
                <Pressable testID="promote-close" onPress={() => setPSheet(false)} hitSlop={10} accessibilityLabel="Close" accessibilityRole="button">
                  <X color={theme.colors.muted} size={22} />
                </Pressable>
              </View>
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <Text style={sharedStyles.confirmTxt}>
                  Promotion keeps the previous enrollment as history — it is marked “promoted”, never
                  edited or deleted.
                </Text>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={sharedStyles.label}>Target year</Text>
                    <TextInput
                      testID="promote-year"
                      value={pf.to_year}
                      onChangeText={(v: any) => setPf((p: any) => ({ ...p, to_year: v }))}
                      keyboardType="number-pad"
                      placeholder="3"
                      placeholderTextColor={theme.colors.muted}
                      style={sharedStyles.input}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={sharedStyles.label}>Target semester</Text>
                    <TextInput
                      testID="promote-semester"
                      value={pf.to_semester}
                      onChangeText={(v: any) => setPf((p: any) => ({ ...p, to_semester: v }))}
                      keyboardType="number-pad"
                      placeholder="5"
                      placeholderTextColor={theme.colors.muted}
                      style={sharedStyles.input}
                    />
                  </View>
                </View>

                <Text style={sharedStyles.label}>Target section (optional)</Text>
                <View style={sharedStyles.chipRow}>
                  <ChipBtn label="No section" active={!pf.to_section_id} onPress={() => setPf((p: any) => ({ ...p, to_section_id: '' }))} />
                  {promoteSections.map((s: any) => (
                    <ChipBtn key={s.id} label={s.name} active={pf.to_section_id === s.id} onPress={() => setPf((p: any) => ({ ...p, to_section_id: s.id }))} testID={`promote-section-${s.name}`} />
                  ))}
                </View>

                <Text style={sharedStyles.label}>Students on this page ({pSel.length} selected)</Text>
                <View style={sharedStyles.chipRow}>
                  <ChipBtn label="Select all" active={false} onPress={() => setPSel(roster.map((r: any) => r.student_id))} testID="promote-select-all" />
                  <ChipBtn label="Clear" active={false} onPress={() => setPSel([])} />
                </View>
                <View style={sharedStyles.chipRow}>
                  {roster.map((r: any) => {
                    const on = pSel.includes(r.student_id);
                    return (
                      <ChipBtn
                        key={r.id}
                        label={r.student_code ? `${r.student_name} (${r.student_code})` : r.student_name}
                        active={on}
                        onPress={() => setPSel((prev: any) => (on ? prev.filter((x: any) => x !== r.student_id) : [...prev, r.student_id]))}
                        testID={`promote-student-${r.student_id}`}
                      />
                    );
                  })}
                </View>

                {pErr ? <Text style={sharedStyles.err}>{pErr}</Text> : null}
                <Pressable testID="promote-save" onPress={savePromote} disabled={busy} style={sharedStyles.cta} accessibilityLabel="Promote" accessibilityRole="button">
                  {busy ? <ActivityIndicator color={theme.colors.onBrandPrimary} /> : <Text style={sharedStyles.ctaTxt}>Promote {pSel.length || ''} Student{pSel.length === 1 ? '' : 's'}</Text>}
                </Pressable>
                <View style={{ height: 24 }} />
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>
  );
}

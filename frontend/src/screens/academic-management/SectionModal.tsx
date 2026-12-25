import sharedStyles from './sharedStyles';
import { View, Text, ScrollView, Pressable, ActivityIndicator, TextInput, Modal, KeyboardAvoidingView, Platform } from 'react-native';
import { X } from 'lucide-react-native';
import { theme } from '@/src/theme';
import { ChipBtn } from '@/src/ui';

export default function SectionModal({
  branches, busy, programBranches, saveSection, secEdit, secErr,
  secModal, secf, setSecModal, setSecf,
}: any) {
  return (
        <Modal visible={secModal} transparent animationType="slide" onRequestClose={() => setSecModal(false)}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={sharedStyles.backdrop}>
            <View style={sharedStyles.sheet}>
              <View style={sharedStyles.sheetHeader}>
                <Text style={sharedStyles.sheetTitle}>{secEdit ? 'Edit Section' : 'Add Section'}</Text>
                <Pressable testID="section-close" onPress={() => setSecModal(false)} hitSlop={10} accessibilityLabel="Close" accessibilityRole="button">
                  <X color={theme.colors.muted} size={22} />
                </Pressable>
              </View>
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <Text style={sharedStyles.label}>Section name</Text>
                <TextInput
                  testID="section-name"
                  value={secf.name}
                  onChangeText={(v: any) => setSecf((p: any) => ({ ...p, name: v }))}
                  placeholder="A"
                  autoCapitalize="characters"
                  placeholderTextColor={theme.colors.muted}
                  style={sharedStyles.input}
                />
                <Text style={sharedStyles.label}>Academic year</Text>
                <TextInput
                  testID="section-year"
                  value={secf.year}
                  onChangeText={(v: any) => setSecf((p: any) => ({ ...p, year: v }))}
                  keyboardType="number-pad"
                  placeholder="2"
                  placeholderTextColor={theme.colors.muted}
                  style={sharedStyles.input}
                />
                <Text style={sharedStyles.label}>Branch (optional)</Text>
                <View style={sharedStyles.chipRow}>
                  <ChipBtn label="All branches" active={!secf.branch_id} onPress={() => setSecf((p: any) => ({ ...p, branch_id: '' }))} />
                  {programBranches.map((b: any) => (
                    <ChipBtn
                      key={b.id}
                      label={b.code}
                      active={secf.branch_id === b.id}
                      onPress={() => setSecf((p: any) => ({ ...p, branch_id: b.id }))}
                    />
                  ))}
                </View>
                {secErr ? <Text style={sharedStyles.err}>{secErr}</Text> : null}
                <Pressable testID="section-save" onPress={saveSection} disabled={busy} style={sharedStyles.cta} accessibilityLabel={`(secEdit) ? 'Save Changes' : 'Create Section'`} accessibilityRole="button">
                  {busy ? <ActivityIndicator color={theme.colors.onBrandPrimary} /> : <Text style={sharedStyles.ctaTxt}>{secEdit ? 'Save Changes' : 'Create Section'}</Text>}
                </Pressable>
                <View style={{ height: 24 }} />
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>
  );
}

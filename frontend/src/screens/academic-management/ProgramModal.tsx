import sharedStyles from './sharedStyles';
import { View, Text, ScrollView, Pressable, ActivityIndicator, TextInput, Modal, KeyboardAvoidingView, Platform } from 'react-native';
import { X } from 'lucide-react-native';
import { theme } from '@/src/theme';

export default function ProgramModal({
  busy, pEdit, pErr, pModal, pf, saveProgram,
  setPModal, setPf,
}: any) {
  return (
        <Modal visible={pModal} transparent animationType="slide" onRequestClose={() => setPModal(false)}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={sharedStyles.backdrop}>
            <View style={sharedStyles.sheet}>
              <View style={sharedStyles.sheetHeader}>
                <Text style={sharedStyles.sheetTitle}>{pEdit ? 'Edit Programme' : 'Add Programme'}</Text>
                <Pressable testID="program-close" onPress={() => setPModal(false)} hitSlop={10} accessibilityLabel="Close" accessibilityRole="button">
                  <X color={theme.colors.muted} size={22} />
                </Pressable>
              </View>
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <Text style={sharedStyles.label}>Programme name</Text>
                <TextInput
                  testID="program-name"
                  value={pf.name}
                  onChangeText={(v: any) => setPf((p: any) => ({ ...p, name: v }))}
                  placeholder="B.Tech"
                  placeholderTextColor={theme.colors.muted}
                  style={sharedStyles.input}
                />
                <Text style={sharedStyles.label}>Code (optional — derived from name if blank)</Text>
                <TextInput
                  testID="program-code"
                  value={pf.code}
                  onChangeText={(v: any) => setPf((p: any) => ({ ...p, code: v }))}
                  placeholder="BTECH"
                  autoCapitalize="characters"
                  placeholderTextColor={theme.colors.muted}
                  style={sharedStyles.input}
                />
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={sharedStyles.label}>Duration (years)</Text>
                    <TextInput
                      testID="program-duration"
                      value={pf.duration}
                      onChangeText={(v: any) => setPf((p: any) => ({ ...p, duration: v }))}
                      keyboardType="number-pad"
                      placeholder="4"
                      placeholderTextColor={theme.colors.muted}
                      style={sharedStyles.input}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={sharedStyles.label}>Semesters / year</Text>
                    <TextInput
                      testID="program-sems"
                      value={pf.sems}
                      onChangeText={(v: any) => setPf((p: any) => ({ ...p, sems: v }))}
                      keyboardType="number-pad"
                      placeholder="2"
                      placeholderTextColor={theme.colors.muted}
                      style={sharedStyles.input}
                    />
                  </View>
                </View>
                {pErr ? <Text style={sharedStyles.err}>{pErr}</Text> : null}
                <Pressable testID="program-save" onPress={saveProgram} disabled={busy} style={sharedStyles.cta} accessibilityLabel={`(pEdit) ? 'Save Changes' : 'Create Programme'`} accessibilityRole="button">
                  {busy ? <ActivityIndicator color={theme.colors.onBrandPrimary} /> : <Text style={sharedStyles.ctaTxt}>{pEdit ? 'Save Changes' : 'Create Programme'}</Text>}
                </Pressable>
                <View style={{ height: 24 }} />
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>
  );
}

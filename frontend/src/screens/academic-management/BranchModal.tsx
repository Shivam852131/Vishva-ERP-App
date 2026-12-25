import sharedStyles from './sharedStyles';
import { View, Text, ScrollView, Pressable, ActivityIndicator, TextInput, Modal, KeyboardAvoidingView, Platform } from 'react-native';
import { X } from 'lucide-react-native';
import { theme } from '@/src/theme';

export default function BranchModal({
  bEdit, bErr, bModal, bf, busy, saveBranch,
  setBModal, setBf,
}: any) {
  return (
        <Modal visible={bModal} transparent animationType="slide" onRequestClose={() => setBModal(false)}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={sharedStyles.backdrop}>
            <View style={sharedStyles.sheet}>
              <View style={sharedStyles.sheetHeader}>
                <Text style={sharedStyles.sheetTitle}>{bEdit ? 'Edit Branch' : 'Add Branch'}</Text>
                <Pressable testID="branch-close" onPress={() => setBModal(false)} hitSlop={10} accessibilityLabel="Close" accessibilityRole="button">
                  <X color={theme.colors.muted} size={22} />
                </Pressable>
              </View>
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <Text style={sharedStyles.label}>Branch name</Text>
                <TextInput
                  testID="branch-name"
                  value={bf.name}
                  onChangeText={(v: any) => setBf((p: any) => ({ ...p, name: v }))}
                  placeholder="Computer Science and Engineering"
                  placeholderTextColor={theme.colors.muted}
                  style={sharedStyles.input}
                />
                <Text style={sharedStyles.label}>Short code (optional — initials used if blank)</Text>
                <TextInput
                  testID="branch-code"
                  value={bf.code}
                  onChangeText={(v: any) => setBf((p: any) => ({ ...p, code: v }))}
                  placeholder="CSE"
                  autoCapitalize="characters"
                  placeholderTextColor={theme.colors.muted}
                  style={sharedStyles.input}
                />
                {bErr ? <Text style={sharedStyles.err}>{bErr}</Text> : null}
                <Pressable testID="branch-save" onPress={saveBranch} disabled={busy} style={sharedStyles.cta} accessibilityLabel={`(bEdit) ? 'Save Changes' : 'Create Branch'`} accessibilityRole="button">
                  {busy ? <ActivityIndicator color={theme.colors.onBrandPrimary} /> : <Text style={sharedStyles.ctaTxt}>{bEdit ? 'Save Changes' : 'Create Branch'}</Text>}
                </Pressable>
                <View style={{ height: 24 }} />
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>
  );
}

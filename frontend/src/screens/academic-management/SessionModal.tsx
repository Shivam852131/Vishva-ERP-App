import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, TextInput, Modal, KeyboardAvoidingView, Platform, Switch } from 'react-native';
import { X } from 'lucide-react-native';
import { theme } from '@/src/theme';

export default function SessionModal({
  busy, sEdit, sErr, sModal, saveSession, setSModal,
  setSf, sf,
}: any) {
  return (
        <Modal visible={sModal} transparent animationType="slide" onRequestClose={() => setSModal(false)}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={sharedStyles.backdrop}>
            <View style={sharedStyles.sheet}>
              <View style={sharedStyles.sheetHeader}>
                <Text style={sharedStyles.sheetTitle}>{sEdit ? 'Edit Session' : 'Add Academic Session'}</Text>
                <Pressable testID="session-close" onPress={() => setSModal(false)} hitSlop={10} accessibilityLabel="Close" accessibilityRole="button">
                  <X color={theme.colors.muted} size={22} />
                </Pressable>
              </View>
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <Text style={sharedStyles.label}>Session name</Text>
                <TextInput
                  testID="session-name"
                  value={sf.name}
                  onChangeText={(v: any) => setSf((p: any) => ({ ...p, name: v }))}
                  placeholder="2025-2026"
                  placeholderTextColor={theme.colors.muted}
                  style={sharedStyles.input}
                />
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={sharedStyles.label}>Start (YYYY-MM-DD)</Text>
                    <TextInput
                      testID="session-start"
                      value={sf.start}
                      onChangeText={(v: any) => setSf((p: any) => ({ ...p, start: v }))}
                      placeholder="2025-07-01"
                      placeholderTextColor={theme.colors.muted}
                      style={sharedStyles.input}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={sharedStyles.label}>End (YYYY-MM-DD)</Text>
                    <TextInput
                      testID="session-end"
                      value={sf.end}
                      onChangeText={(v: any) => setSf((p: any) => ({ ...p, end: v }))}
                      placeholder="2026-06-30"
                      placeholderTextColor={theme.colors.muted}
                      style={sharedStyles.input}
                    />
                  </View>
                </View>
                <View style={styles.switchRow}>
                  <Text style={sharedStyles.label}>Set as current session</Text>
                  <Switch
                    testID="session-current"
                    value={sf.is_current}
                    onValueChange={(v: any) => setSf((p: any) => ({ ...p, is_current: v }))}
                    trackColor={{ true: theme.colors.brandPrimary, false: theme.colors.border }}
                   accessibilityLabel="Set as current session" accessibilityRole="switch"/>
                </View>
                {sErr ? <Text style={sharedStyles.err}>{sErr}</Text> : null}
                <Pressable testID="session-save" onPress={saveSession} disabled={busy} style={sharedStyles.cta} accessibilityLabel={`(sEdit) ? 'Save Changes' : 'Create Session'`} accessibilityRole="button">
                  {busy ? <ActivityIndicator color={theme.colors.onBrandPrimary} /> : <Text style={sharedStyles.ctaTxt}>{sEdit ? 'Save Changes' : 'Create Session'}</Text>}
                </Pressable>
                <View style={{ height: 24 }} />
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>
  );
}

const styles = StyleSheet.create({
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }
});

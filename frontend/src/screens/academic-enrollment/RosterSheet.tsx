import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, Modal, KeyboardAvoidingView, Platform } from 'react-native';
import { X } from 'lucide-react-native';
import { theme } from '@/src/theme';
import { Card } from '@/src/ui';

export default function RosterSheet({
  branchCode, busy, matchingSubjects, programs, roster, rosterTotal,
  saveSubjectRoster, sbErr, sbSheet, sections, setSbSheet, sfBranch,
  sfProgram, sfSection, sfSem, sfYear,
}: any) {
  return (
        <Modal visible={sbSheet} transparent animationType="slide" onRequestClose={() => setSbSheet(false)}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={sharedStyles.backdrop}>
            <View style={sharedStyles.sheet}>
              <View style={sharedStyles.sheetHeader}>
                <Text style={sharedStyles.sheetTitle}>Build Subject Roster</Text>
                <Pressable testID="subject-roster-close" onPress={() => setSbSheet(false)} hitSlop={10} accessibilityLabel="Close" accessibilityRole="button">
                  <X color={theme.colors.muted} size={22} />
                </Pressable>
              </View>
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <Text style={sharedStyles.confirmTxt}>
                  Enroll every active student of the filtered class into every active subject of that
                  year and semester. Existing links are skipped — nothing is overwritten.
                </Text>
                <Card style={styles.summaryCard}>
                  <Text style={sharedStyles.meta}>Programme: {programs.find((p: any) => p.id === sfProgram)?.name || 'not selected'}</Text>
                  <Text style={sharedStyles.meta}>Year {sfYear || '?'} · Semester {sfSem || '?'}{sfBranch ? ` · ${branchCode(sfBranch) || ''}` : ''}{sfSection ? ` · Section ${sections.find((s: any) => s.id === sfSection)?.name || ''}` : ''}</Text>
                  <Text style={sharedStyles.meta}>Subjects that will be linked: {matchingSubjects.length}</Text>
                  <Text style={sharedStyles.meta}>Students currently in this class: {rosterTotal}</Text>
                </Card>
                {sbErr ? <Text style={sharedStyles.err}>{sbErr}</Text> : null}
                <Pressable testID="subject-roster-save" onPress={saveSubjectRoster} disabled={busy} style={sharedStyles.cta} accessibilityLabel="Build Roster" accessibilityRole="button">
                  {busy ? <ActivityIndicator color={theme.colors.onBrandPrimary} /> : <Text style={sharedStyles.ctaTxt}>Build Roster</Text>}
                </Pressable>
                <View style={{ height: 24 }} />
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>
  );
}

const styles = StyleSheet.create({
  summaryCard: { marginTop: 12, padding: theme.screen.pad(theme.spacing.md) }
});

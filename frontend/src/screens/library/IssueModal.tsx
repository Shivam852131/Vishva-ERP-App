import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, Modal, ActivityIndicator } from 'react-native';
import { theme } from '@/src/theme';
import { X } from 'lucide-react-native';

export default function IssueModal({
  booksSafe, handleAdminIssueBook, issueBookId, issueDays, issueStudentQuery, issuingBook,
  setIssueBookId, setIssueDays, setIssueStudentQuery, setShowIssueModal, showIssueModal,
}: any) {
  return (
        <Modal visible={showIssueModal} transparent animationType="slide" onRequestClose={() => setShowIssueModal(false)}>
          <View style={sharedStyles.modalOverlay}>
            <View style={sharedStyles.modalContent}>
              <View style={sharedStyles.modalHeader}>
                <Text style={sharedStyles.modalTitle}>Circulation: Issue Book</Text>
                <Pressable onPress={() => setShowIssueModal(false)} style={sharedStyles.closeBtn} accessibilityLabel="Close" accessibilityRole="button" hitSlop={8}>
                  <X size={20} color={theme.colors.muted} />
                </Pressable>
              </View>

              <Text style={sharedStyles.inputLabel}>Select Book *</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
                {booksSafe.map((b: any) => {
                  const bId = b._id || b.id || '';
                  return (
                    <Pressable
                      key={bId || b.title}
                      onPress={() => setIssueBookId(bId)}
                      style={[styles.modalBookChip, issueBookId === bId && styles.modalBookChipActive]}
                     accessibilityLabel={`b.title`} accessibilityRole="button">
                      <Text style={[styles.modalBookChipText, issueBookId === bId && styles.modalBookChipTextActive]}>
                        {b.title}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <Text style={sharedStyles.inputLabel}>Student Roll Number or ID *</Text>
              <TextInput
                testID="issue-student-input"
                style={sharedStyles.input}
                placeholder="Enter roll number (e.g. CS2026-042) or email"
                placeholderTextColor={theme.colors.muted}
                value={issueStudentQuery}
                onChangeText={setIssueStudentQuery}
              />

              <Text style={sharedStyles.inputLabel}>Loan Duration (Days)</Text>
              <TextInput
                style={sharedStyles.input}
                keyboardType="numeric"
                placeholder="14"
                placeholderTextColor={theme.colors.muted}
                value={issueDays}
                onChangeText={setIssueDays}
              />

              <Pressable
                testID="confirm-admin-issue-btn"
                disabled={issuingBook}
                onPress={handleAdminIssueBook}
                style={sharedStyles.submitBtn}
               accessibilityLabel="Confirm Loan & Handover" accessibilityRole="button">
                {issuingBook ? (
                  <ActivityIndicator color={theme.colors.white} />
                ) : (
                  <Text style={sharedStyles.submitBtnText}>Confirm Loan & Handover</Text>
                )}
              </Pressable>
            </View>
          </View>
        </Modal>
  );
}

const styles = StyleSheet.create({
  modalBookChip: { paddingHorizontal: theme.screen.pad(12), paddingVertical: 6, borderRadius: theme.radius.sm, backgroundColor: theme.colors.surfaceTertiary, marginRight: 8, borderWidth: 1, borderColor: theme.colors.border },
  modalBookChipActive: { backgroundColor: theme.colors.brandTertiary, borderColor: theme.colors.brandPrimary },
  modalBookChipText: { fontSize: 11, color: theme.colors.onSurface },
  modalBookChipTextActive: { color: theme.colors.brandPrimary, fontWeight: '700' }
});

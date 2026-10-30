import { View, Text, StyleSheet, ScrollView, Pressable, Modal, TextInput, ActivityIndicator } from 'react-native';
import { Send, X } from 'lucide-react-native';
import { theme } from '@/src/theme';

export default function ApplyLeaveModal({
  byCourse, child, handleApplyLeave, leaveDate, leaveReason, selectedCourseId,
  setLeaveDate, setLeaveReason, setSelectedCourseId, setShowLeaveModal, showLeaveModal, submittingLeave,
  todayStr,
}: any) {
  return (
        <Modal
          visible={showLeaveModal}
          transparent
          animationType="fade"
          onRequestClose={() => setShowLeaveModal(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <View>
                  <Text style={styles.modalTitle}>Submit Leave Note</Text>
                  <Text style={styles.modalSubtitle}>Excuse request for {child?.name || 'your ward'}</Text>
                </View>
                <Pressable onPress={() => setShowLeaveModal(false)} style={styles.modalCloseBtn} accessibilityLabel="Close" accessibilityRole="button" hitSlop={8}>
                  <X size={20} color={theme.colors.muted} />
                </Pressable>
              </View>

              <View style={styles.modalForm}>
                <Text style={styles.inputLabel}>Date of Absence (YYYY-MM-DD)</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder={todayStr}
                  placeholderTextColor={theme.colors.muted}
                  value={leaveDate}
                  onChangeText={setLeaveDate}
                />

                <Text style={styles.inputLabel}>Reason / Medical Note</Text>
                <TextInput
                  style={[styles.textInput, styles.textArea]}
                  placeholder="E.g. Medical illness (fever), family function..."
                  placeholderTextColor={theme.colors.muted}
                  multiline
                  numberOfLines={4}
                  value={leaveReason}
                  onChangeText={setLeaveReason}
                />

                {byCourse.length > 0 && (
                  <>
                    <Text style={styles.inputLabel}>Course (Optional - Leave blank for full day)</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.coursePickerScroll}>
                      <Pressable
                        onPress={() => setSelectedCourseId('')}
                        style={[styles.courseChip, !selectedCourseId && styles.courseChipActive]}
                       accessibilityLabel="Full Day" accessibilityRole="button">
                        <Text style={[styles.courseChipText, !selectedCourseId && styles.courseChipTextActive]}>
                          Full Day
                        </Text>
                      </Pressable>
                      {byCourse.map((c: any) => (
                        <Pressable
                          key={c.course_id}
                          onPress={() => setSelectedCourseId(c.course_id)}
                          style={[styles.courseChip, selectedCourseId === c.course_id && styles.courseChipActive]}
                         accessibilityLabel={`c.course_name`} accessibilityRole="button">
                          <Text
                            style={[
                              styles.courseChipText,
                              selectedCourseId === c.course_id && styles.courseChipTextActive,
                            ]}
                          >
                            {c.course_name}
                          </Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                  </>
                )}

                <Pressable
                  onPress={handleApplyLeave}
                  disabled={submittingLeave}
                  style={styles.submitBtn}
                 accessibilityLabel="Submit to Faculty Advisor" accessibilityRole="button">
                  {submittingLeave ? (
                    <ActivityIndicator color={theme.colors.white} size="small" />
                  ) : (
                    <>
                      <Send size={16} color={theme.colors.white} />
                      <Text style={styles.submitBtnText}>Submit to Faculty Advisor</Text>
                    </>
                  )}
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: theme.screen.pad(theme.spacing.lg),
  },
  modalCard: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.xl,
    padding: theme.screen.pad(theme.spacing.xl),
    ...theme.shadow.xl,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: theme.colors.text,
  },
  modalSubtitle: {
    fontSize: 12,
    color: theme.colors.muted,
    marginTop: 2,
  },
  modalCloseBtn: {
    padding: theme.screen.pad(4),
  },
  modalForm: {
    marginTop: theme.spacing.lg,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.text,
    marginBottom: 6,
    marginTop: 10,
  },
  textInput: {
    backgroundColor: theme.colors.surfaceTertiary,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.screen.pad(12),
    paddingVertical: 10,
    fontSize: 14,
    color: theme.colors.text,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  textArea: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  coursePickerScroll: {
    flexDirection: 'row',
    marginVertical: 4,
  },
  courseChip: {
    paddingHorizontal: theme.screen.pad(12),
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surfaceTertiary,
    marginRight: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  courseChipActive: {
    backgroundColor: theme.colors.brandPrimary,
    borderColor: theme.colors.brandPrimary,
  },
  courseChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.text,
  },
  courseChipTextActive: {
    color: theme.colors.white,
    fontWeight: '700',
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.brandPrimary,
    paddingVertical: 14,
    borderRadius: theme.radius.md,
    marginTop: theme.spacing.xl,
    ...theme.shadow.md,
  },
  submitBtnText: {
    color: theme.colors.white,
    fontSize: 15,
    fontWeight: '700',
  }
});

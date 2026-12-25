import { LEAVE_TYPES, QUICK_REASONS } from './constants';
import { validateDate, isDateBefore } from './helpers';
import sharedStyles from './sharedStyles';
import { View, Text, ScrollView, StyleSheet, Pressable, TextInput, ActivityIndicator, Modal } from 'react-native';
import { Calendar, CheckCircle2, Send, ChevronDown, X } from 'lucide-react-native';
import { theme } from '@/src/theme';
import Animated, { FadeInUp } from 'react-native-reanimated';

export default function CreateModal({
  courses, formErrors, handleCloseCreateModal, handleSubmitLeave, leaveEndDate, leaveReason,
  leaveStartDate, leaveType, selectedCourse, setFormErrors, setLeaveEndDate, setLeaveReason,
  setLeaveStartDate, setLeaveType, setSelectedCourse, setShowQuickReasons, setShowTypePicker, showCreateModal,
  showQuickReasons, showTypePicker, submitting,
}: any) {
  return (
      <Modal visible={showCreateModal} transparent animationType="slide" onRequestClose={handleCloseCreateModal}>
        <View style={sharedStyles.modalOverlay}>
          <Pressable style={sharedStyles.modalBackdrop} onPress={handleCloseCreateModal}  accessibilityLabel="Close" accessibilityRole="button"/>
          <Animated.View entering={FadeInUp} style={sharedStyles.modalContent}>
            <View style={sharedStyles.modalHeader}>
              <View>
                <Text style={sharedStyles.modalTitle}>Request Leave</Text>
                <Text style={styles.modalSub}>Fill in the details below</Text>
              </View>
              <Pressable onPress={handleCloseCreateModal} style={sharedStyles.modalClose} accessibilityLabel="Close" accessibilityRole="button" hitSlop={8}>
                <X size={20} color={theme.colors.muted} />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: '70%' }}>
              <Text style={styles.formLabel}>Leave Type</Text>
              <Pressable style={styles.typePicker} onPress={() => setShowTypePicker(!showTypePicker)} accessibilityLabel={`${LEAVE_TYPES.find((t: any) => t.key === leaveType)?.label}`} accessibilityRole="button">
                <View style={styles.typePickerLeft}>
                  {LEAVE_TYPES.find((t: any) => t.key === leaveType)?.icon}
                  <Text style={styles.typePickerText}>{LEAVE_TYPES.find((t: any) => t.key === leaveType)?.label}</Text>
                </View>
                <ChevronDown size={16} color={theme.colors.muted} style={showTypePicker ? { transform: [{ rotate: '180deg' }] } : {}} />
              </Pressable>

              {showTypePicker && (
                <View style={styles.typeDropdown}>
                  {LEAVE_TYPES.map((t: any) => (
                    <Pressable
                      key={t.key}
                      style={[styles.typeOption, leaveType === t.key && { backgroundColor: t.bgColor }]}
                      onPress={() => { setLeaveType(t.key); setShowTypePicker(false); }}
                     accessibilityLabel={`t.icon`} accessibilityRole="button">
                      <View style={styles.typeOptionLeft}>
                        {t.icon}
                        <Text style={[styles.typeOptionText, leaveType === t.key && { color: t.color }]}>{t.label}</Text>
                      </View>
                      {leaveType === t.key && <CheckCircle2 size={16} color={t.color} />}
                    </Pressable>
                  ))}
                </View>
              )}

              <Text style={styles.formLabel}>Start Date *</Text>
              <TextInput
                style={[styles.formInput, formErrors.date && styles.formInputError]}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={theme.colors.muted}
                value={leaveStartDate}
                onChangeText={(text: any) => { setLeaveStartDate(text); if (formErrors.date) setFormErrors((prev: any) => ({ ...prev, date: undefined })); }}
                keyboardType="default"
                maxLength={10}
              />
              {formErrors.date ? <Text style={styles.formError}>{formErrors.date}</Text> : null}

              <Text style={styles.formLabel}>End Date (optional)</Text>
              <TextInput
                style={[styles.formInput, formErrors.endDate && styles.formInputError]}
                placeholder="YYYY-MM-DD (for multi-day)"
                placeholderTextColor={theme.colors.muted}
                value={leaveEndDate}
                onChangeText={(text: any) => { setLeaveEndDate(text); if (formErrors.endDate) setFormErrors((prev: any) => ({ ...prev, endDate: undefined })); }}
                keyboardType="default"
                maxLength={10}
              />
              {formErrors.endDate ? <Text style={styles.formError}>{formErrors.endDate}</Text> : null}
              {leaveEndDate && leaveStartDate && validateDate(leaveStartDate) && validateDate(leaveEndDate) && isDateBefore(leaveStartDate, leaveEndDate) && (
                <View style={styles.datePreview}>
                  <Calendar size={12} color={theme.colors.brandPrimary} />
                  <Text style={styles.datePreviewTxt}>
                    {leaveStartDate} → {leaveEndDate}
                  </Text>
                </View>
              )}

              <Text style={styles.formLabel}>Reason *</Text>
              <TextInput
                style={[styles.formInput, styles.formTextArea, formErrors.reason && styles.formInputError]}
                placeholder="Describe your reason for leave (min 10 characters)..."
                placeholderTextColor={theme.colors.muted}
                value={leaveReason}
                onChangeText={(text: any) => { setLeaveReason(text); if (formErrors.reason) setFormErrors((prev: any) => ({ ...prev, reason: undefined })); }}
                multiline
                numberOfLines={3}
              />
              {formErrors.reason ? <Text style={styles.formError}>{formErrors.reason}</Text> : null}
              <Text style={styles.charCount}>{leaveReason.length} / 10 min</Text>
              <Pressable onPress={() => setShowQuickReasons(!showQuickReasons)} style={styles.quickToggle} accessibilityLabel="Quick reasons" accessibilityRole="button">
                <Text style={styles.quickToggleTxt}>Quick reasons</Text>
                <ChevronDown size={14} color={theme.colors.brandPrimary} style={showQuickReasons ? { transform: [{ rotate: '180deg' }] } : {}} />
              </Pressable>
              {showQuickReasons && (
                <View style={styles.quickReasons}>
                  {QUICK_REASONS.map((r: any) => (
                    <Pressable key={r} style={styles.quickChip} onPress={() => { setLeaveReason(r); setShowQuickReasons(false); if (formErrors.reason) setFormErrors((prev: any) => ({ ...prev, reason: undefined })); }} accessibilityLabel={`r`} accessibilityRole="button">
                      <Text style={styles.quickChipTxt}>{r}</Text>
                    </Pressable>
                  ))}
                </View>
              )}

              <Text style={styles.formLabel}>Course (optional)</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
                <Pressable
                  style={[styles.courseChip, !selectedCourse && styles.courseChipActive]}
                  onPress={() => setSelectedCourse('')}
                 accessibilityLabel="General" accessibilityRole="button">
                  <Text style={[styles.courseChipText, !selectedCourse && styles.courseChipTextActive]}>General</Text>
                </Pressable>
                {(courses || []).map((c: any) => (
                  <Pressable
                    key={c.id || c._id}
                    style={[styles.courseChip, selectedCourse === (c.id || c._id) && styles.courseChipActive]}
                    onPress={() => setSelectedCourse(c.id || c._id)}
                   accessibilityLabel={`c.name`} accessibilityRole="button">
                    <Text style={[styles.courseChipText, selectedCourse === (c.id || c._id) && styles.courseChipTextActive]}>{c.name}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </ScrollView>

            <Pressable
              style={[styles.submitBtn, submitting && styles.submitBtnDisabled]}
              onPress={handleSubmitLeave}
              disabled={submitting}
             accessibilityLabel="Submit Request" accessibilityRole="button">
              {submitting ? (
                <ActivityIndicator color={theme.colors.white} size="small" />
              ) : (
                <>
                  <Send size={16} color={theme.colors.white} />
                  <Text style={styles.submitBtnTxt}>Submit Request</Text>
                </>
              )}
            </Pressable>
          </Animated.View>
        </View>
      </Modal>
  );
}

const styles = StyleSheet.create({
  modalSub: { fontSize: 12, color: theme.colors.muted, marginTop: 2 },
  formLabel: { fontSize: 12, fontWeight: '700', color: theme.colors.text, marginBottom: 6, marginTop: 12 },
  typePicker: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, paddingHorizontal: theme.screen.pad(14), paddingVertical: 12, backgroundColor: theme.colors.bg },
  typePickerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  typePickerText: { fontSize: 14, color: theme.colors.text, fontWeight: '600' },
  typeDropdown: { marginTop: 4, backgroundColor: theme.colors.surfaceSecondary, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, overflow: 'hidden' },
  typeOption: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: theme.screen.pad(14), paddingVertical: 10 },
  typeOptionLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  typeOptionText: { fontSize: 13, color: theme.colors.text, fontWeight: '500' },
  formInput: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, paddingHorizontal: theme.screen.pad(14), paddingVertical: 12, fontSize: 14, color: theme.colors.text, backgroundColor: theme.colors.bg },
  formInputError: { borderColor: theme.colors.error },
  formError: { fontSize: 11, color: theme.colors.error, marginTop: 4, fontWeight: '500' },
  datePreview: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4, marginBottom: 4 },
  datePreviewTxt: { fontSize: 12, color: theme.colors.brandPrimary, fontWeight: '600' },
  formTextArea: { height: 80, textAlignVertical: 'top' },
  charCount: { fontSize: 10, color: theme.colors.muted, textAlign: 'right', marginTop: 2 },
  quickToggle: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  quickToggleTxt: { fontSize: 12, color: theme.colors.brandPrimary, fontWeight: '600' },
  quickReasons: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  quickChip: { paddingHorizontal: theme.screen.pad(10), paddingVertical: 5, borderRadius: 8, backgroundColor: theme.colors.bg, borderWidth: 1, borderColor: theme.colors.border },
  quickChipTxt: { fontSize: 11, color: theme.colors.text },
  courseChip: { paddingHorizontal: theme.screen.pad(12), paddingVertical: 6, borderRadius: 16, backgroundColor: theme.colors.bg, borderWidth: 1, borderColor: theme.colors.border, marginRight: 8 },
  courseChipActive: { backgroundColor: theme.colors.brandPrimary, borderColor: theme.colors.brandPrimary },
  courseChipText: { fontSize: 12, fontWeight: '600', color: theme.colors.text },
  courseChipTextActive: { color: theme.colors.white },
  submitBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: theme.colors.brandPrimary, paddingVertical: 14, borderRadius: 10, marginTop: 8 },
  submitBtnDisabled: { opacity: 0.5 },
  submitBtnTxt: { fontSize: 15, fontWeight: '700', color: theme.colors.white }
});

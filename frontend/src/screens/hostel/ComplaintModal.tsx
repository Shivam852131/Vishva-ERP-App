import { COMPLAINT_CATEGORIES } from './constants';
import sharedStyles from './sharedStyles';
import { View, Text, ScrollView, Pressable, TextInput, Modal, ActivityIndicator } from 'react-native';
import { theme } from '@/src/theme';
import { X } from 'lucide-react-native';

export default function ComplaintModal({
  compCategory, compDesc, compTitle, handleSubmitComplaint, setCompCategory, setCompDesc,
  setCompTitle, setShowComplaintModal, showComplaintModal, submittingComp,
}: any) {
  return (
        <Modal visible={showComplaintModal} transparent animationType="slide" onRequestClose={() => setShowComplaintModal(false)}>
          <View style={sharedStyles.modalOverlay}>
            <View style={sharedStyles.modalContent}>
              <View style={sharedStyles.modalHeader}>
                <Text style={sharedStyles.modalTitle}>Lodge Maintenance & Repair Ticket</Text>
                <Pressable onPress={() => setShowComplaintModal(false)} style={sharedStyles.closeBtn} accessibilityLabel="Close" accessibilityRole="button" hitSlop={8}><X size={20} color={theme.colors.muted} /></Pressable>
              </View>

              <Text style={sharedStyles.inputLabel}>Category *</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
                {COMPLAINT_CATEGORIES.map((c: any) => (
                  <Pressable key={c} onPress={() => setCompCategory(c)} style={[sharedStyles.modalChip, compCategory === c && sharedStyles.modalChipActive]} accessibilityLabel={`c`} accessibilityRole="button">
                    <Text style={[sharedStyles.modalChipText, compCategory === c && sharedStyles.modalChipTextActive]}>{c}</Text>
                  </Pressable>
                ))}
              </ScrollView>

              <Text style={sharedStyles.inputLabel}>Issue Summary *</Text>
              <TextInput testID="comp-title-input" style={sharedStyles.input} placeholder="e.g. Geyser not heating in Room 304" placeholderTextColor={theme.colors.muted} value={compTitle} onChangeText={setCompTitle} />

              <Text style={sharedStyles.inputLabel}>Detailed Description *</Text>
              <TextInput style={[sharedStyles.input, { height: 75, textAlignVertical: 'top' }]} multiline placeholder="Describe the fault clearly for the maintenance team" placeholderTextColor={theme.colors.muted} value={compDesc} onChangeText={setCompDesc} />

              <Pressable testID="submit-maintenance-ticket-btn" disabled={submittingComp} onPress={handleSubmitComplaint} style={sharedStyles.submitBtn} accessibilityLabel="Dispatch Maintenance Ticket" accessibilityRole="button">
                {submittingComp ? <ActivityIndicator color={theme.colors.white} /> : <Text style={sharedStyles.submitBtnText}>Dispatch Maintenance Ticket</Text>}
              </Pressable>
            </View>
          </View>
        </Modal>
  );
}

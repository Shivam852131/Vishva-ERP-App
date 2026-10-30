import sharedStyles from './sharedStyles';
import { View, Text, ScrollView, Pressable, TextInput, Modal, ActivityIndicator } from 'react-native';
import { theme } from '@/src/theme';
import type { Hostel } from '@/src/types';
import { Bed, X } from 'lucide-react-native';

export default function AssignModal({
  assignBed, assignHostelId, assignRoom, assignStudentQuery, assigningBed, handleAdminAssignBed,
  hostelsSafe, setAssignBed, setAssignHostelId, setAssignRoom, setAssignStudentQuery, setShowAssignModal,
  showAssignModal,
}: any) {
  return (
        <Modal visible={showAssignModal} transparent animationType="slide" onRequestClose={() => setShowAssignModal(false)}>
          <View style={sharedStyles.modalOverlay}>
            <View style={sharedStyles.modalContent}>
              <View style={sharedStyles.modalHeader}>
                <Text style={sharedStyles.modalTitle}>Assign Room & Bed to Student</Text>
                <Pressable onPress={() => setShowAssignModal(false)} style={sharedStyles.closeBtn} accessibilityLabel="Close" accessibilityRole="button" hitSlop={8}><X size={20} color={theme.colors.muted} /></Pressable>
              </View>

              <Text style={sharedStyles.inputLabel}>Select Hostel Block *</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
                {hostelsSafe.map((h: any) => (
                  <Pressable key={h.id} onPress={() => setAssignHostelId(h.id)} style={[sharedStyles.modalChip, assignHostelId === h.id && sharedStyles.modalChipActive]} accessibilityLabel={`h.name`} accessibilityRole="button">
                    <Text style={[sharedStyles.modalChipText, assignHostelId === h.id && sharedStyles.modalChipTextActive]}>{h.name}</Text>
                  </Pressable>
                ))}
              </ScrollView>

              <Text style={sharedStyles.inputLabel}>Student Roll Number or ID *</Text>
              <TextInput testID="assign-student-input" style={sharedStyles.input} placeholder="Enter student roll (e.g., CS-104)" placeholderTextColor={theme.colors.muted} value={assignStudentQuery} onChangeText={setAssignStudentQuery} />

              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={sharedStyles.inputLabel}>Room Number *</Text>
                  <TextInput testID="assign-room-input" style={sharedStyles.input} placeholder="e.g. 204" placeholderTextColor={theme.colors.muted} value={assignRoom} onChangeText={setAssignRoom} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={sharedStyles.inputLabel}>Bed</Text>
                  <TextInput style={sharedStyles.input} placeholder="Bed A" placeholderTextColor={theme.colors.muted} value={assignBed} onChangeText={setAssignBed} />
                </View>
              </View>

              <Pressable testID="confirm-assign-bed-btn" disabled={assigningBed} onPress={handleAdminAssignBed} style={sharedStyles.submitBtn} accessibilityLabel="Confirm Allocation" accessibilityRole="button">
                {assigningBed ? <ActivityIndicator color={theme.colors.white} /> : <Text style={sharedStyles.submitBtnText}>Confirm Allocation</Text>}
              </Pressable>
            </View>
          </View>
        </Modal>
  );
}

import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, ScrollView, Pressable, Modal, ActivityIndicator } from 'react-native';
import { theme } from '@/src/theme';
import { Bus, X } from 'lucide-react-native';

export default function EnrollModal({
  enrollRoute, enrolling, handleEnroll, selectedStop, setSelectedStop, setShowEnrollModal,
  showEnrollModal,
}: any) {
  return (
        <Modal visible={showEnrollModal} transparent animationType="slide" onRequestClose={() => setShowEnrollModal(false)}>
          <View style={sharedStyles.modalOverlay}>
            <View style={sharedStyles.modalContent}>
              <View style={sharedStyles.modalHeader}>
                <Text style={sharedStyles.modalTitle}>Enroll for Campus Bus Pass</Text>
                <Pressable onPress={() => setShowEnrollModal(false)} style={sharedStyles.closeBtn} accessibilityLabel="Close" accessibilityRole="button" hitSlop={8}><X size={20} color={theme.colors.muted} /></Pressable>
              </View>

              <Text style={sharedStyles.inputLabel}>Selected Route: {enrollRoute?.route_name}</Text>
              <Text style={styles.modalNotice}>
                Vehicle: {enrollRoute?.vehicle_number} • Morning Pickup: {enrollRoute?.morning_time || '07:30 AM'}
              </Text>

              <Text style={[sharedStyles.inputLabel, { marginTop: 12 }]}>Select Your Designated Pickup Stop *</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
                {(enrollRoute?.stops || []).map((s: any, i: any) => (
                  <Pressable
                    key={i}
                    onPress={() => setSelectedStop(s.name)}
                    style={[styles.modalStopChip, selectedStop === s.name && styles.modalStopChipActive]}
                   accessibilityLabel={`s.name`} accessibilityRole="button">
                    <Text style={[styles.modalStopChipText, selectedStop === s.name && styles.modalStopChipTextActive]}>
                      {s.name} ({s.time})
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>

              <Pressable testID="confirm-enroll-route-btn" disabled={enrolling} onPress={handleEnroll} style={sharedStyles.submitBtn} accessibilityLabel="Confirm Enrollment" accessibilityRole="button">
                {enrolling ? <ActivityIndicator color={theme.colors.white} /> : <Text style={sharedStyles.submitBtnText}>Confirm Enrollment</Text>}
              </Pressable>
            </View>
          </View>
        </Modal>
  );
}

const styles = StyleSheet.create({
  modalNotice: { fontSize: 12, color: theme.colors.muted, marginBottom: 10 },
  modalStopChip: { paddingHorizontal: theme.screen.pad(12), paddingVertical: 7, borderRadius: theme.radius.sm, backgroundColor: theme.colors.surfaceTertiary, marginRight: 8, borderWidth: 1, borderColor: theme.colors.border },
  modalStopChipActive: { backgroundColor: theme.colors.emerald50, borderColor: theme.colors.emerald700 },
  modalStopChipText: { fontSize: 11, color: theme.colors.onSurface },
  modalStopChipTextActive: { color: theme.colors.emerald700, fontWeight: '700' }
});

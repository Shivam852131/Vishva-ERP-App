import sharedStyles from './sharedStyles';
import { View, Text, Pressable, TextInput, Modal, ActivityIndicator } from 'react-native';
import { theme } from '@/src/theme';
import { X } from 'lucide-react-native';

export default function GatePassModal({
  gateDestination, gateOutTime, gateReason, gateReturn, handleApplyGatePass, setGateDestination,
  setGateOutTime, setGateReason, setGateReturn, setShowGatePassModal, showGatePassModal, submittingGatePass,
}: any) {
  return (
        <Modal visible={showGatePassModal} transparent animationType="slide" onRequestClose={() => setShowGatePassModal(false)}>
          <View style={sharedStyles.modalOverlay}>
            <View style={sharedStyles.modalContent}>
              <View style={sharedStyles.modalHeader}>
                <Text style={sharedStyles.modalTitle}>Request Campus Outing / Gate Pass</Text>
                <Pressable onPress={() => setShowGatePassModal(false)} style={sharedStyles.closeBtn} accessibilityLabel="Close" accessibilityRole="button" hitSlop={8}><X size={20} color={theme.colors.muted} /></Pressable>
              </View>

              <Text style={sharedStyles.inputLabel}>Reason for Outing *</Text>
              <TextInput testID="gate-reason-input" style={sharedStyles.input} placeholder="e.g., Weekend home visit, medical appointment" placeholderTextColor={theme.colors.muted} value={gateReason} onChangeText={setGateReason} />

              <Text style={sharedStyles.inputLabel}>Destination *</Text>
              <TextInput style={sharedStyles.input} placeholder="e.g., Home (Delhi) or City Hospital" placeholderTextColor={theme.colors.muted} value={gateDestination} onChangeText={setGateDestination} />

              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={sharedStyles.inputLabel}>Out Time *</Text>
                  <TextInput style={sharedStyles.input} placeholder="05:00 PM Today" placeholderTextColor={theme.colors.muted} value={gateOutTime} onChangeText={setGateOutTime} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={sharedStyles.inputLabel}>Expected Return *</Text>
                  <TextInput style={sharedStyles.input} placeholder="09:00 PM Tomorrow" placeholderTextColor={theme.colors.muted} value={gateReturn} onChangeText={setGateReturn} />
                </View>
              </View>

              <Pressable testID="submit-gatepass-request-btn" disabled={submittingGatePass} onPress={handleApplyGatePass} style={sharedStyles.submitBtn} accessibilityLabel="Submit to Warden" accessibilityRole="button">
                {submittingGatePass ? <ActivityIndicator color={theme.colors.white} /> : <Text style={sharedStyles.submitBtnText}>Submit to Warden</Text>}
              </Pressable>
            </View>
          </View>
        </Modal>
  );
}

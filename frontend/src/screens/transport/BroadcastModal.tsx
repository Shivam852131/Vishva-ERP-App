import sharedStyles from './sharedStyles';
import { View, Text, Pressable, TextInput, Modal, Alert, ActivityIndicator } from 'react-native';
import { theme } from '@/src/theme';
import { X } from 'lucide-react-native';

export default function BroadcastModal({
  broadcastDelay, broadcastMsg, broadcasting, handleBroadcastDelay, setBroadcastDelay, setBroadcastMsg,
  setShowBroadcastModal, showBroadcastModal,
}: any) {
  return (
        <Modal visible={showBroadcastModal} transparent animationType="slide" onRequestClose={() => setShowBroadcastModal(false)}>
          <View style={sharedStyles.modalOverlay}>
            <View style={sharedStyles.modalContent}>
              <View style={sharedStyles.modalHeader}>
                <Text style={sharedStyles.modalTitle}>Broadcast Route Delay Alert</Text>
                <Pressable onPress={() => setShowBroadcastModal(false)} style={sharedStyles.closeBtn} accessibilityLabel="Close" accessibilityRole="button" hitSlop={8}><X size={20} color={theme.colors.muted} /></Pressable>
              </View>

              <Text style={sharedStyles.inputLabel}>Delay in Minutes</Text>
              <TextInput style={sharedStyles.input} keyboardType="numeric" placeholder="15" placeholderTextColor={theme.colors.muted} value={broadcastDelay} onChangeText={setBroadcastDelay} />

              <Text style={sharedStyles.inputLabel}>Custom Message (Optional)</Text>
              <TextInput style={[sharedStyles.input, { height: 60, textAlignVertical: 'top' }]} multiline placeholder="e.g. Heavy traffic along Expressway, expect delay." placeholderTextColor={theme.colors.muted} value={broadcastMsg} onChangeText={setBroadcastMsg} />

              <Pressable testID="confirm-broadcast-btn" disabled={broadcasting} onPress={handleBroadcastDelay} style={[sharedStyles.submitBtn, { backgroundColor: theme.colors.amber600 }]} accessibilityLabel="Broadcast Alert via Socket & Push" accessibilityRole="button">
                {broadcasting ? <ActivityIndicator color={theme.colors.white} /> : <Text style={sharedStyles.submitBtnText}>Broadcast Alert via Socket & Push</Text>}
              </Pressable>
            </View>
          </View>
        </Modal>
  );
}

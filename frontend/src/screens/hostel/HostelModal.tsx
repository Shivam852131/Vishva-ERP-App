import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, Modal, ActivityIndicator } from 'react-native';
import { theme } from '@/src/theme';
import type { Hostel } from '@/src/types';
import { Phone, X } from 'lucide-react-native';

export default function HostelModal({
  editHostelId, handleSaveHostel, hostelContact, hostelName, hostelRooms, hostelType,
  hostelWarden, savingHostel, setHostelContact, setHostelName, setHostelRooms, setHostelType,
  setHostelWarden, setShowHostelModal, showHostelModal,
}: any) {
  return (
        <Modal visible={showHostelModal} transparent animationType="slide" onRequestClose={() => setShowHostelModal(false)}>
          <View style={sharedStyles.modalOverlay}>
            <View style={sharedStyles.modalContent}>
              <View style={sharedStyles.modalHeader}>
                <Text style={sharedStyles.modalTitle}>{editHostelId ? 'Edit Hostel Details' : 'Add New Hostel Block'}</Text>
                <Pressable onPress={() => setShowHostelModal(false)} style={sharedStyles.closeBtn} accessibilityLabel="Close" accessibilityRole="button" hitSlop={8}><X size={20} color={theme.colors.muted} /></Pressable>
              </View>

              <ScrollView style={{ maxHeight: 420 }}>
                <Text style={sharedStyles.inputLabel}>Hostel Name *</Text>
                <TextInput style={sharedStyles.input} placeholder="e.g. Aryabhata Hall of Residence" placeholderTextColor={theme.colors.muted} value={hostelName} onChangeText={setHostelName} />

                <Text style={sharedStyles.inputLabel}>Hostel Type</Text>
                <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
                  {['Boys', 'Girls', 'Co-Ed'].map((t: any) => (
                    <Pressable key={t} onPress={() => setHostelType(t)} style={[styles.typeSelectBtn, hostelType === t && styles.typeSelectBtnActive]} accessibilityLabel={`t`} accessibilityRole="button">
                      <Text style={[styles.typeSelectText, hostelType === t && styles.typeSelectTextActive]}>{t}</Text>
                    </Pressable>
                  ))}
                </View>

                <Text style={sharedStyles.inputLabel}>Total Rooms</Text>
                <TextInput style={sharedStyles.input} keyboardType="numeric" placeholder="50" placeholderTextColor={theme.colors.muted} value={hostelRooms} onChangeText={setHostelRooms} />

                <Text style={sharedStyles.inputLabel}>Warden Name</Text>
                <TextInput style={sharedStyles.input} placeholder="Dr. S. K. Verma" placeholderTextColor={theme.colors.muted} value={hostelWarden} onChangeText={setHostelWarden} />

                <Text style={sharedStyles.inputLabel}>Warden Emergency Phone</Text>
                <TextInput style={sharedStyles.input} keyboardType="phone-pad" placeholder="+91 98765 43210" placeholderTextColor={theme.colors.muted} value={hostelContact} onChangeText={setHostelContact} />
              </ScrollView>

              <Pressable testID="submit-hostel-form-btn" disabled={savingHostel} onPress={handleSaveHostel} style={sharedStyles.submitBtn} accessibilityLabel={`(editHostelId) ? 'Update Hostel' : 'Create Hostel'`} accessibilityRole="button">
                {savingHostel ? <ActivityIndicator color={theme.colors.white} /> : <Text style={sharedStyles.submitBtnText}>{editHostelId ? 'Update Hostel' : 'Create Hostel'}</Text>}
              </Pressable>
            </View>
          </View>
        </Modal>
  );
}

const styles = StyleSheet.create({
  typeSelectBtn: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: theme.radius.sm, backgroundColor: theme.colors.surfaceTertiary },
  typeSelectBtnActive: { backgroundColor: theme.colors.teal600 },
  typeSelectText: { fontSize: 12, fontWeight: '600', color: theme.colors.muted },
  typeSelectTextActive: { color: theme.colors.white, fontWeight: '800' }
});

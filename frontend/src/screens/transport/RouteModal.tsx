import sharedStyles from './sharedStyles';
import { View, Text, ScrollView, Pressable, TextInput, Modal, ActivityIndicator } from 'react-native';
import { theme } from '@/src/theme';
import { Bus, Phone, X } from 'lucide-react-native';

export default function RouteModal({
  editRouteId, formCapacity, formDriverName, formDriverPhone, formEveningTime, formMorningTime,
  formRouteName, formStopsText, formVehicleNo, handleSaveRoute, savingRoute, setFormCapacity,
  setFormDriverName, setFormDriverPhone, setFormEveningTime, setFormMorningTime, setFormRouteName, setFormStopsText,
  setFormVehicleNo, setShowRouteModal, showRouteModal,
}: any) {
  return (
        <Modal visible={showRouteModal} transparent animationType="slide" onRequestClose={() => setShowRouteModal(false)}>
          <View style={sharedStyles.modalOverlay}>
            <View style={sharedStyles.modalContent}>
              <View style={sharedStyles.modalHeader}>
                <Text style={sharedStyles.modalTitle}>{editRouteId ? 'Edit Bus Route' : 'Add New Bus Route'}</Text>
                <Pressable onPress={() => setShowRouteModal(false)} style={sharedStyles.closeBtn} accessibilityLabel="Close" accessibilityRole="button" hitSlop={8}><X size={20} color={theme.colors.muted} /></Pressable>
              </View>

              <ScrollView style={{ maxHeight: 420 }}>
                <Text style={sharedStyles.inputLabel}>Route Name *</Text>
                <TextInput style={sharedStyles.input} placeholder="e.g. Route 7 - Noida Express" placeholderTextColor={theme.colors.muted} value={formRouteName} onChangeText={setFormRouteName} />

                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={sharedStyles.inputLabel}>Bus Vehicle No. *</Text>
                    <TextInput style={sharedStyles.input} placeholder="UP-16-AB-1234" placeholderTextColor={theme.colors.muted} value={formVehicleNo} onChangeText={setFormVehicleNo} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={sharedStyles.inputLabel}>Capacity (Seats)</Text>
                    <TextInput style={sharedStyles.input} keyboardType="numeric" placeholder="45" placeholderTextColor={theme.colors.muted} value={formCapacity} onChangeText={setFormCapacity} />
                  </View>
                </View>

                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={sharedStyles.inputLabel}>Driver Name</Text>
                    <TextInput style={sharedStyles.input} placeholder="Ramesh Singh" placeholderTextColor={theme.colors.muted} value={formDriverName} onChangeText={setFormDriverName} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={sharedStyles.inputLabel}>Driver Phone</Text>
                    <TextInput style={sharedStyles.input} keyboardType="phone-pad" placeholder="+91 98765 43210" placeholderTextColor={theme.colors.muted} value={formDriverPhone} onChangeText={setFormDriverPhone} />
                  </View>
                </View>

                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={sharedStyles.inputLabel}>Morning Departure</Text>
                    <TextInput style={sharedStyles.input} placeholder="07:15 AM" placeholderTextColor={theme.colors.muted} value={formMorningTime} onChangeText={setFormMorningTime} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={sharedStyles.inputLabel}>Evening Return</Text>
                    <TextInput style={sharedStyles.input} placeholder="04:30 PM" placeholderTextColor={theme.colors.muted} value={formEveningTime} onChangeText={setFormEveningTime} />
                  </View>
                </View>

                <Text style={sharedStyles.inputLabel}>Stops (Format: Name (Time), Name (Time))</Text>
                <TextInput
                  style={[sharedStyles.input, { height: 60, textAlignVertical: 'top' }]}
                  multiline
                  placeholder="e.g. City Center (07:10), Botanical Garden (07:25), Campus (07:50)"
                  placeholderTextColor={theme.colors.muted}
                  value={formStopsText}
                  onChangeText={setFormStopsText}
                />
              </ScrollView>

              <Pressable testID="submit-route-form-btn" disabled={savingRoute} onPress={handleSaveRoute} style={sharedStyles.submitBtn} accessibilityLabel={`(editRouteId) ? 'Save Changes' : 'Create Route'`} accessibilityRole="button">
                {savingRoute ? <ActivityIndicator color={theme.colors.white} /> : <Text style={sharedStyles.submitBtnText}>{editRouteId ? 'Save Changes' : 'Create Route'}</Text>}
              </Pressable>
            </View>
          </View>
        </Modal>
  );
}

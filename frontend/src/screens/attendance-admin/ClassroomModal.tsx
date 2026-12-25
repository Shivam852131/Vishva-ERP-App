import sharedStyles from './sharedStyles';
import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Modal, TextInput, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { theme } from '@/src/theme';
import type { Classroom } from '@/src/types';

export default function ClassroomModal({ onClose, onSubmit }: any) {
  const [form, setForm] = useState({
    name: '',
    building: '',
    floor: '1',
    capacity: '60',
    lat: '28.6139',
    lng: '77.2090',
    radius_m: '30',
  });
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (!form.name.trim()) return Alert.alert('Error', 'Room name is required');
    setLoading(true);
    try {
      await onSubmit({
        name: form.name,
        building: form.building,
        floor: parseInt(form.floor) || 1,
        capacity: parseInt(form.capacity) || 60,
        lat: parseFloat(form.lat) || 0,
        lng: parseFloat(form.lng) || 0,
        radius_m: parseInt(form.radius_m) || 30,
        beacons: [],
        wifi_bssids: [],
        wifi_ssid_pattern: 'Campus-WiFi',
      });
      onClose();
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to create classroom');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet">
      <SafeAreaView style={sharedStyles.modalContainer}>
        <View style={sharedStyles.modalHeader}>
          <Text style={sharedStyles.modalTitle}>Configure Smart Classroom</Text>
          <TouchableOpacity onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" hitSlop={8}>
            <X size={24} color={theme.colors.text} />
          </TouchableOpacity>
        </View>
        <ScrollView style={sharedStyles.modalContent}>
          <Text style={sharedStyles.inputLabel}>Room Name *</Text>
          <TextInput
            style={sharedStyles.input}
            value={form.name}
            onChangeText={(v) => setForm((p) => ({ ...p, name: v }))}
            placeholder="e.g. Newton Hall 301"
            placeholderTextColor={theme.colors.muted}
          />

          <Text style={sharedStyles.inputLabel}>Building / Wing</Text>
          <TextInput
            style={sharedStyles.input}
            value={form.building}
            onChangeText={(v) => setForm((p) => ({ ...p, building: v }))}
            placeholder="e.g. Science & Tech Block"
            placeholderTextColor={theme.colors.muted}
          />

          <View style={sharedStyles.row}>
            <View style={sharedStyles.halfInput}>
              <Text style={sharedStyles.inputLabel}>Floor</Text>
              <TextInput
                style={sharedStyles.input}
                value={form.floor}
                onChangeText={(v) => setForm((p) => ({ ...p, floor: v }))}
                keyboardType="numeric"
              />
            </View>
            <View style={sharedStyles.halfInput}>
              <Text style={sharedStyles.inputLabel}>Capacity (Seats)</Text>
              <TextInput
                style={sharedStyles.input}
                value={form.capacity}
                onChangeText={(v) => setForm((p) => ({ ...p, capacity: v }))}
                keyboardType="numeric"
              />
            </View>
          </View>

          <View style={sharedStyles.row}>
            <View style={sharedStyles.halfInput}>
              <Text style={sharedStyles.inputLabel}>Latitude</Text>
              <TextInput
                style={sharedStyles.input}
                value={form.lat}
                onChangeText={(v) => setForm((p) => ({ ...p, lat: v }))}
                keyboardType="decimal-pad"
              />
            </View>
            <View style={sharedStyles.halfInput}>
              <Text style={sharedStyles.inputLabel}>Longitude</Text>
              <TextInput
                style={sharedStyles.input}
                value={form.lng}
                onChangeText={(v) => setForm((p) => ({ ...p, lng: v }))}
                keyboardType="decimal-pad"
              />
            </View>
          </View>

          <Text style={sharedStyles.inputLabel}>Geofence Radius (meters)</Text>
          <TextInput
            style={sharedStyles.input}
            value={form.radius_m}
            onChangeText={(v) => setForm((p) => ({ ...p, radius_m: v }))}
            keyboardType="numeric"
          />

          <TouchableOpacity style={sharedStyles.submitBtn} onPress={handleSubmit} disabled={loading} accessibilityLabel="Save Classroom" accessibilityRole="button">
            {loading ? <ActivityIndicator color={theme.colors.white} /> : <Text style={sharedStyles.submitBtnText}>Save Classroom</Text>}
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

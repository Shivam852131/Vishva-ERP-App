import sharedStyles from './sharedStyles';
import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Modal, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Bell, X, CheckCircle2, Send } from 'lucide-react-native';
import { theme } from '@/src/theme';

export default function NotificationModal({ onClose, onSend }: any) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);

  const handleSend = async () => {
    setLoading(true);
    try {
      const res = await onSend({});
      setResult(res);
    } catch (e: any) {
      Alert.alert('Error', e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet">
      <SafeAreaView style={sharedStyles.modalContainer}>
        <View style={sharedStyles.modalHeader}>
          <Text style={sharedStyles.modalTitle}>Broadcast Absentee Alerts</Text>
          <TouchableOpacity onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" hitSlop={8}>
            <X size={24} color={theme.colors.text} />
          </TouchableOpacity>
        </View>
        <View style={sharedStyles.modalContent}>
          <View style={styles.notifInfoCard}>
            <Bell size={28} color={theme.colors.brandPrimary} />
            <Text style={styles.notifInfoTitle}>Automated Parent Notification</Text>
            <Text style={styles.notifInfoDesc}>
              Instantly notify parents of all students marked absent today across the following channels:
            </Text>
            <View style={styles.notifChannels}>
              <Text style={styles.notifChannel}>📱 In-App Alerts</Text>
              <Text style={styles.notifChannel}>🔔 Push (FCM)</Text>
              <Text style={styles.notifChannel}>📧 Email Notice</Text>
              <Text style={styles.notifChannel}>💬 SMS Gateway</Text>
            </View>
          </View>

          {result && (
            <View style={styles.notifResultCard}>
              <CheckCircle2 size={22} color={theme.colors.emerald600} />
              <Text style={styles.notifResultText}>
                Dispatched {result.notifications_sent} absentee notifications successfully.
              </Text>
            </View>
          )}

          <TouchableOpacity style={sharedStyles.submitBtn} onPress={handleSend} disabled={loading} accessibilityLabel={`(loading) ? 'Dispatching Broadcast...' : 'Broadcast Notices Now'`} accessibilityRole="button">
            {loading ? <ActivityIndicator color={theme.colors.white} /> : <Send size={18} color={theme.colors.white} />}
            <Text style={sharedStyles.submitBtnText}>{loading ? 'Dispatching Broadcast...' : 'Broadcast Notices Now'}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  notifInfoCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.xl,
    padding: theme.screen.pad(theme.spacing.xl),
    alignItems: 'center',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  notifInfoTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: theme.colors.text,
    marginTop: 10,
  },
  notifInfoDesc: {
    fontSize: 13,
    color: theme.colors.muted,
    marginTop: 6,
    textAlign: 'center',
    lineHeight: 18,
  },
  notifChannels: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
    justifyContent: 'center',
  },
  notifChannel: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.brandPrimary,
    backgroundColor: 'rgba(99, 102, 241, 0.1)',
    paddingHorizontal: theme.screen.pad(10),
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
  },
  notifResultCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.colors.emerald100,
    borderRadius: theme.radius.md,
    padding: theme.screen.pad(theme.spacing.md),
    marginBottom: 16,
  },
  notifResultText: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.emerald800,
    flex: 1,
  }
});

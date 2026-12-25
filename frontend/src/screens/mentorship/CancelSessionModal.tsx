import sharedStyles from './sharedStyles';
import React, { useState } from 'react';
import { View, Text, Pressable, Modal, Alert } from 'react-native';
import { X } from 'lucide-react-native';
import { api } from '@/src/api';
import type { MentorshipSession } from '@/src/types';
import { theme } from '@/src/theme';
import { Button } from '@/src/ui';

export default function CancelSessionModal({ visible, session, onClose, onCancelled }: {
  visible: boolean;
  session: MentorshipSession | null;
  onClose: () => void;
  onCancelled: () => void;
}) {
  const [busy, setBusy] = useState(false);

  if (!session) return null;

  const cancel = async () => {
    setBusy(true);
    try {
      await api(`/mentorship/sessions/${session.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'cancelled' }),
      });
      Alert.alert('Session cancelled');
      onCancelled();
      onClose();
    } catch (e: any) {
      Alert.alert('Could not cancel', e?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={sharedStyles.sheetBackdrop}>
        <View style={[sharedStyles.sheet, { maxHeight: '40%' }]}>
          <View style={sharedStyles.modalHeaderPlain}>
            <Text style={sharedStyles.modalTitle}>Cancel session?</Text>
            <Pressable onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" hitSlop={8}>
              <X size={22} color={theme.colors.muted} />
            </Pressable>
          </View>
          <Text style={sharedStyles.bodyText}>
            Are you sure you want to cancel "{session.topic}"?
          </Text>
          <View style={{ flexDirection: 'row', gap: 12, marginTop: 16 }}>
            <View style={{ flex: 1 }}>
              <Button label="Keep it" variant="secondary" onPress={onClose} />
            </View>
            <View style={{ flex: 1 }}>
              <Button label={busy ? 'Cancelling...' : 'Cancel session'} loading={busy} onPress={cancel} style={{ backgroundColor: theme.colors.error }} />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

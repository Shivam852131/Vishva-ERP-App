import sharedStyles from './sharedStyles';
import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, Pressable, Modal, Alert } from 'react-native';
import { Users, X } from 'lucide-react-native';
import { api } from '@/src/api';
import type { Mentor, MentorshipConnection } from '@/src/types';
import { theme } from '@/src/theme';
import { ChipBtn, Button, EmptyState, Input } from '@/src/ui';

export default function BookSessionModal({ visible, connections, onClose, onBooked }: {
  visible: boolean;
  connections: MentorshipConnection[];
  onClose: () => void;
  onBooked: () => void;
}) {
  const active = connections.filter(c => c.status === 'active');
  const [connectionId, setConnectionId] = useState<string | null>(null);
  const [topic, setTopic] = useState('');
  const [agenda, setAgenda] = useState('');
  const [daysAhead, setDaysAhead] = useState('2');
  const [duration, setDuration] = useState('45');
  const [busy, setBusy] = useState(false);

  const selected = connectionId || active[0]?.id || null;

  useEffect(() => {
    if (!visible) {
      setTopic('');
      setAgenda('');
      setDaysAhead('2');
      setDuration('45');
      setBusy(false);
    }
  }, [visible]);

  const book = async () => {
    if (!selected) {
      Alert.alert('No active mentor', 'Connect with a mentor before booking a session.');
      return;
    }
    if (!topic.trim()) {
      Alert.alert('Add a topic', 'What should this session cover?');
      return;
    }
    setBusy(true);
    try {
      const scheduledAt = new Date(Date.now() + (Number(daysAhead) || 1) * 86400000).toISOString();
      await api('/mentorship/sessions', {
        method: 'POST',
        body: JSON.stringify({
          connectionId: selected,
          topic: topic.trim(),
          agenda: agenda.trim(),
          scheduledAt,
          durationMinutes: Number(duration) || 45,
        }),
      });
      Alert.alert('Session booked', 'Your mentor will confirm the slot.');
      onBooked();
      onClose();
    } catch (e: any) {
      Alert.alert('Could not book', e?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={sharedStyles.sheetBackdrop}>
        <View style={sharedStyles.sheet}>
          <View style={sharedStyles.modalHeaderPlain}>
            <Text style={sharedStyles.modalTitle}>Book a session</Text>
            <Pressable onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" hitSlop={8}>
              <X size={22} color={theme.colors.muted} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ gap: 14, paddingBottom: 20 }}>
            {active.length === 0 ? (
              <EmptyState
                title="No active mentors"
                sub="Send a mentorship request first."
                icon={<Users size={40} color={theme.colors.muted} />}
              />
            ) : (
              <>
                <View style={{ gap: 8 }}>
                  <Text style={sharedStyles.inputLabel}>Mentor</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {active.map(connection => (
                      <ChipBtn
                        key={connection.id}
                        label={connection.mentor_name}
                        active={selected === connection.id}
                        onPress={() => setConnectionId(connection.id)}
                      />
                    ))}
                  </ScrollView>
                </View>

                <Input label="Topic" value={topic} onChangeText={setTopic} placeholder="e.g. Mock system design interview" />
                <Input
                  label="Agenda (optional)"
                  value={agenda}
                  onChangeText={setAgenda}
                  placeholder="What should you both prepare?"
                  multiline
                  style={{ height: 70, textAlignVertical: 'top' }}
                />
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <Input label="In (days)" value={daysAhead} onChangeText={setDaysAhead} keyboardType="numeric" containerStyle={{ flex: 1 }} />
                  <Input label="Duration (min)" value={duration} onChangeText={setDuration} keyboardType="numeric" containerStyle={{ flex: 1 }} />
                </View>
                <Button label="Book session" loading={busy} onPress={book} />
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

import sharedStyles from './sharedStyles';
import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, Modal, Alert } from 'react-native';
import { X, Plus } from 'lucide-react-native';
import { api } from '@/src/api';
import { theme } from '@/src/theme';
import { Button, Input } from '@/src/ui';

export default function GoalModal({ visible, onClose, onCreated }: {
  visible: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [milestones, setMilestones] = useState(['', '', '']);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) {
      setTitle('');
      setDescription('');
      setMilestones(['', '', '']);
      setBusy(false);
    }
  }, [visible]);

  const create = async () => {
    if (!title.trim()) {
      Alert.alert('Add a title', 'What is the goal?');
      return;
    }
    setBusy(true);
    try {
      const filled = milestones.map(m => m.trim()).filter(Boolean);
      await api('/mentorship/goals', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || undefined,
          milestones: filled.length > 0 ? filled : undefined,
        }),
      });
      Alert.alert('Goal created', 'Track your progress from the Goals tab.');
      onCreated();
      onClose();
    } catch (e: any) {
      Alert.alert('Could not create goal', e?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={sharedStyles.sheetBackdrop}>
        <View style={sharedStyles.sheet}>
          <View style={sharedStyles.modalHeaderPlain}>
            <Text style={sharedStyles.modalTitle}>New goal</Text>
            <Pressable onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" hitSlop={8}>
              <X size={22} color={theme.colors.muted} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ gap: 14, paddingBottom: 20 }}>
            <Input label="Goal" value={title} onChangeText={setTitle} placeholder="e.g. Land a backend internship" />
            <Input
              label="Description (optional)"
              value={description}
              onChangeText={setDescription}
              placeholder="Why is this important to you?"
              multiline
              style={{ height: 70, textAlignVertical: 'top' }}
            />
            <Text style={sharedStyles.inputLabel}>Milestones</Text>
            {milestones.map((milestone, index) => (
              <Input
                key={index}
                value={milestone}
                onChangeText={(value: string) => setMilestones(prev => prev.map((m, i) => (i === index ? value : m)))}
                placeholder={`Milestone ${index + 1}`}
              />
            ))}
            <Pressable onPress={() => setMilestones(prev => [...prev, ''])} style={styles.addRow} accessibilityLabel="Add milestone" accessibilityRole="button">
              <Plus size={14} color={theme.colors.brandPrimary} />
              <Text style={styles.addRowText}>Add milestone</Text>
            </Pressable>
            <Button label="Create goal" loading={busy} onPress={create} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  addRowText: { fontSize: 12, fontWeight: '700', color: theme.colors.brandPrimary }
});

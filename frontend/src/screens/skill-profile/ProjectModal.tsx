import sharedStyles from './sharedStyles';
import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, Modal, Alert } from 'react-native';
import { X } from 'lucide-react-native';
import { api } from '@/src/api';
import { theme } from '@/src/theme';
import { Button, Input } from '@/src/ui';

export default function ProjectModal({ visible, onClose, onSaved }: {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [repoUrl, setRepoUrl] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!title.trim()) {
      Alert.alert('Add a title', 'What is the project called?');
      return;
    }
    setBusy(true);
    try {
      await api('/skills/projects', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          repoUrl: repoUrl.trim() || null,
        }),
      });
      setTitle('');
      setDescription('');
      setRepoUrl('');
      onSaved();
      onClose();
    } catch (e: any) {
      Alert.alert('Could not save', e?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={sharedStyles.sheetBackdrop}>
        <View style={sharedStyles.sheet}>
          <View style={sharedStyles.sheetHeader}>
            <View>
              <Text style={sharedStyles.modalTitle}>Add Project</Text>
              <Text style={sharedStyles.modalSubtitle}>Document your project work</Text>
            </View>
            <Pressable onPress={onClose} style={sharedStyles.closeBtn} accessibilityLabel="Close" accessibilityRole="button" hitSlop={8}>
              <X size={18} color={theme.colors.muted} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={sharedStyles.formContent}>
            <Input label="Project Title" value={title} onChangeText={setTitle} placeholder="e.g. Campus ride-share app" />
            <Input
              label="Description"
              value={description}
              onChangeText={setDescription}
              placeholder="Problem, your role, and the outcome"
              multiline
              style={styles.textArea}
            />
            <Input label="Repository URL (optional)" value={repoUrl} onChangeText={setRepoUrl} placeholder="https://github.com/..." autoCapitalize="none" />
            <Button label="Save Project" loading={busy} onPress={save} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  textArea: { height: 90, textAlignVertical: 'top' }
});

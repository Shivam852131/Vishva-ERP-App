import sharedStyles from './sharedStyles';
import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, Modal, Alert } from 'react-native';
import { X } from 'lucide-react-native';
import { api } from '@/src/api';
import { theme } from '@/src/theme';
import { Button, Input } from '@/src/ui';

export default function CertificationModal({ visible, onClose, onSaved }: {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState('');
  const [issuer, setIssuer] = useState('');
  const [credentialUrl, setCredentialUrl] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!title.trim() || !issuer.trim()) {
      Alert.alert('Missing details', 'Add both the certificate name and the issuer.');
      return;
    }
    setBusy(true);
    try {
      await api('/skills/certifications', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          issuer: issuer.trim(),
          credentialUrl: credentialUrl.trim() || null,
        }),
      });
      setTitle('');
      setIssuer('');
      setCredentialUrl('');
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
              <Text style={sharedStyles.modalTitle}>Add Certification</Text>
              <Text style={sharedStyles.modalSubtitle}>Add your professional credentials</Text>
            </View>
            <Pressable onPress={onClose} style={sharedStyles.closeBtn} accessibilityLabel="Close" accessibilityRole="button" hitSlop={8}>
              <X size={18} color={theme.colors.muted} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={sharedStyles.formContent}>
            <Input label="Certificate Name" value={title} onChangeText={setTitle} placeholder="e.g. AWS Cloud Practitioner" />
            <Input label="Issued By" value={issuer} onChangeText={setIssuer} placeholder="e.g. Amazon Web Services" />
            <Input label="Credential URL (optional)" value={credentialUrl} onChangeText={setCredentialUrl} placeholder="https://..." autoCapitalize="none" />
            <Button label="Save Certification" loading={busy} onPress={save} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

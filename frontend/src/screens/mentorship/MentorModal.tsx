import Avatar from './Avatar';
import Stars from './Stars';
import sharedStyles from './sharedStyles';
import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, Modal, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Clock, X, CheckCircle2, Globe } from 'lucide-react-native';
import { api } from '@/src/api';
import type { Mentor } from '@/src/types';
import { theme } from '@/src/theme';
import { Card, Button, Input } from '@/src/ui';

export default function MentorModal({ mentor, visible, onClose, onRequested }: {
  mentor: Mentor | null;
  visible: boolean;
  onClose: () => void;
  onRequested: () => void;
}) {
  const [goal, setGoal] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) {
      setGoal('');
      setMessage('');
      setBusy(false);
    }
  }, [visible]);

  if (!mentor) return null;

  const request = async () => {
    if (!goal.trim()) {
      Alert.alert('Add a goal', 'Tell the mentor what you want help with.');
      return;
    }
    setBusy(true);
    try {
      await api(`/mentorship/mentors/${mentor.id}/request`, {
        method: 'POST',
        body: JSON.stringify({
          goal: goal.trim(),
          message: message.trim() || null,
          focusSkills: mentor.expertise.map(e => e.skill_key),
        }),
      });
      Alert.alert('Request sent', `${mentor.name} will review your request shortly.`);
      setGoal('');
      setMessage('');
      onRequested();
      onClose();
    } catch (e: any) {
      Alert.alert('Could not send request', e?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
        <View style={styles.modalHeader}>
          <Pressable onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" hitSlop={8}>
            <X size={22} color={theme.colors.onSurface} />
          </Pressable>
          <Text style={sharedStyles.modalTitle}>Mentor profile</Text>
          <View style={{ width: 22 }} />
        </View>

        <ScrollView contentContainerStyle={{ padding: theme.screen.pad(theme.spacing.lg), paddingBottom: 40, gap: 14 }}>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Avatar name={mentor.name} size={62} />
            <View style={{ flex: 1 }}>
              <Text style={styles.detailName}>{mentor.name}</Text>
              <Text style={styles.detailHeadline}>{mentor.headline}</Text>
              <View style={{ flexDirection: 'row', gap: 12, marginTop: 5 }}>
                <Stars rating={mentor.rating} />
                <Text style={sharedStyles.metaText}>{mentor.experience_years} yrs exp</Text>
                <Text style={sharedStyles.metaText}>{mentor.sessions_completed} sessions</Text>
              </View>
            </View>
          </View>

          <Card style={{ gap: 6 }}>
            <Text style={sharedStyles.sectionLabel}>About</Text>
            <Text style={sharedStyles.bodyText}>{mentor.bio}</Text>
          </Card>

          <Card style={{ gap: 8 }}>
            <Text style={sharedStyles.sectionLabel}>Expertise</Text>
            <View style={sharedStyles.chipWrap}>
              {mentor.expertise.map(skill => (
                <View key={skill.skill_key} style={sharedStyles.chip}>
                  <Text style={sharedStyles.chipText}>{skill.name}</Text>
                </View>
              ))}
            </View>
          </Card>

          {mentor.career_tracks.length > 0 && (
            <Card style={{ gap: 8 }}>
              <Text style={sharedStyles.sectionLabel}>Coaches for</Text>
              <View style={sharedStyles.chipWrap}>
                {mentor.career_tracks.map(track => (
                  <View key={track.key} style={[sharedStyles.chip, { backgroundColor: theme.colors.violet100 }]}>
                    <Text style={[sharedStyles.chipText, { color: theme.colors.violet700 }]}>{track.title}</Text>
                  </View>
                ))}
              </View>
            </Card>
          )}

          <Card style={{ gap: 8 }}>
            <Text style={sharedStyles.sectionLabel}>Availability</Text>
            {mentor.availability.map(slot => (
              <View key={slot} style={styles.slotRow}>
                <Clock size={13} color={theme.colors.brandPrimary} />
                <Text style={sharedStyles.bodyText}>{slot}</Text>
              </View>
            ))}
            <View style={styles.slotRow}>
              <Globe size={13} color={theme.colors.muted} />
              <Text style={sharedStyles.metaText}>Speaks {mentor.languages.join(', ')}</Text>
            </View>
          </Card>

          {mentor.reviews && mentor.reviews.length > 0 && (
            <Card style={{ gap: 10 }}>
              <Text style={sharedStyles.sectionLabel}>Student reviews</Text>
              {mentor.reviews.map((review, index) => (
                <View key={index} style={{ gap: 3 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={styles.reviewName}>{review.student_name}</Text>
                    <Stars rating={review.rating} />
                  </View>
                  {review.feedback ? <Text style={sharedStyles.bodyText}>{review.feedback}</Text> : null}
                </View>
              ))}
            </Card>
          )}

          {mentor.connection_status === 'active' ? (
            <Card style={{ alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={26} color={theme.colors.success} />
              <Text style={styles.connectedText}>You are connected with {mentor.name.split(' ')[0]}</Text>
              <Text style={sharedStyles.bodyText}>Book a session from the Sessions tab.</Text>
            </Card>
          ) : mentor.connection_status === 'pending' ? (
            <Card style={{ alignItems: 'center', gap: 6 }}>
              <Clock size={26} color={theme.colors.warning} />
              <Text style={styles.connectedText}>Request pending</Text>
              <Text style={sharedStyles.bodyText}>You will be notified once it is reviewed.</Text>
            </Card>
          ) : (
            <>
              <Input
                label="What do you want help with?"
                value={goal}
                onChangeText={setGoal}
                placeholder="e.g. Crack product-based company interviews"
              />
              <Input
                label="Message (optional)"
                value={message}
                onChangeText={setMessage}
                placeholder="Introduce yourself briefly"
                multiline
                style={{ height: 90, textAlignVertical: 'top' }}
              />
              <Button label="Send mentorship request" loading={busy} onPress={request} />
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: theme.screen.pad(theme.spacing.lg), paddingVertical: theme.spacing.md,
    borderBottomWidth: 1, borderBottomColor: theme.colors.border,
  },
  detailName: { fontSize: 19, fontWeight: '800', color: theme.colors.onSurface },
  detailHeadline: { fontSize: 13, color: theme.colors.muted, marginTop: 2 },
  slotRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  reviewName: { fontSize: 12, fontWeight: '700', color: theme.colors.onSurface },
  connectedText: { fontSize: 14, fontWeight: '800', color: theme.colors.onSurface }
});

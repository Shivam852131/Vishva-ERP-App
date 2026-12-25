import sharedStyles from './sharedStyles';
import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, Alert } from 'react-native';
import { BarChart3, Plus, X } from 'lucide-react-native';
import { api } from '@/src/api';
import type { LivePoll } from '@/src/types';
import { theme } from '@/src/theme';
import { Button, EmptyState, ProgressBar } from '@/src/ui';
import { subscribeRealtime } from '@/src/realtime/socket';

export default function PollsPanel({ sessionId, initial, isHost }: {
  sessionId: string;
  initial: LivePoll[];
  isHost: boolean;
}) {
  const [polls, setPolls] = useState<LivePoll[]>(initial);
  const [creating, setCreating] = useState(false);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);

  useEffect(() => {
    const offNew = subscribeRealtime<LivePoll>('live:poll', incoming => {
      setPolls(prev => (prev.some(p => p.id === incoming.id) ? prev : [incoming, ...prev]));
    });
    const offUpdate = subscribeRealtime<{ poll_id: string; votes: number[]; total_votes: number }>('live:poll-update', payload => {
      setPolls(prev => prev.map(p => (p.id === payload.poll_id ? { ...p, votes: payload.votes, total_votes: payload.total_votes } : p)));
    });
    const offClosed = subscribeRealtime<{ poll_id: string }>('live:poll-closed', payload => {
      setPolls(prev => prev.map(p => (p.id === payload.poll_id ? { ...p, status: 'closed' } : p)));
    });
    return () => { offNew(); offUpdate(); offClosed(); };
  }, []);

  const vote = async (poll: LivePoll, optionIndex: number) => {
    if (poll.status !== 'open') return;
    try {
      const result = await api<{ votes: number[]; total_votes: number; my_vote: number }>(
        `/live-classes/${sessionId}/polls/${poll.id}/vote`,
        { method: 'POST', body: JSON.stringify({ optionIndex }) },
      );
      setPolls(prev => prev.map(p => (
        p.id === poll.id ? { ...p, votes: result.votes, total_votes: result.total_votes, my_vote: result.my_vote } : p
      )));
    } catch (e: any) {
      Alert.alert('Vote failed', e?.message || 'Please try again.');
    }
  };

  const createPoll = async () => {
    const cleaned = options.map(o => o.trim()).filter(Boolean);
    if (!question.trim() || cleaned.length < 2) {
      Alert.alert('Incomplete poll', 'Add a question and at least two options.');
      return;
    }
    try {
      const created = await api<LivePoll>(`/live-classes/${sessionId}/polls`, {
        method: 'POST',
        body: JSON.stringify({ question: question.trim(), options: cleaned }),
      });
      setPolls(prev => (prev.some(p => p.id === created.id) ? prev : [created, ...prev]));
      setQuestion('');
      setOptions(['', '']);
      setCreating(false);
    } catch (e: any) {
      Alert.alert('Could not create poll', e?.message || 'Please try again.');
    }
  };

  const closePoll = async (pollId: string) => {
    try {
      await api(`/live-classes/${sessionId}/polls/${pollId}/close`, { method: 'POST' });
      setPolls(prev => prev.map(p => (p.id === pollId ? { ...p, status: 'closed' } : p)));
    } catch (e: any) {
      Alert.alert('Could not close poll', e?.message || 'Please try again.');
    }
  };

  return (
    <View style={sharedStyles.panelWrap}>
      <ScrollView
        contentContainerStyle={sharedStyles.panelScrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {isHost && (
          creating ? (
            <View style={styles.pollForm}>
              <View style={styles.pollFormHeader}>
                <Text style={styles.pollFormTitle}>New Poll</Text>
                <Pressable onPress={() => setCreating(false)} accessibilityLabel="Cancel poll" accessibilityRole="button" hitSlop={8}>
                  <X size={16} color={theme.colors.muted} />
                </Pressable>
              </View>
              <TextInput
                style={styles.pollInput}
                value={question}
                onChangeText={setQuestion}
                placeholder="Enter your question..."
                placeholderTextColor={theme.colors.muted}
              />
              {options.map((option, index) => (
                <TextInput
                  key={index}
                  style={styles.pollInput}
                  value={option}
                  onChangeText={value => setOptions(prev => prev.map((o, i) => (i === index ? value : o)))}
                  placeholder={`Option ${index + 1}`}
                  placeholderTextColor={theme.colors.muted}
                />
              ))}
              {options.length < 6 && (
                <Pressable onPress={() => setOptions(prev => [...prev, ''])} style={styles.addOption} accessibilityLabel="Add option" accessibilityRole="button">
                  <Plus size={14} color={theme.colors.brandPrimary} />
                  <Text style={styles.addOptionText}>Add option</Text>
                </Pressable>
              )}
              <Button label="Launch poll" onPress={createPoll} />
            </View>
          ) : (
            <Button label="Create a poll" icon={<Plus size={14} color={theme.colors.white} />} onPress={() => setCreating(true)} />
          )
        )}

        {polls.length === 0 ? (
          <EmptyState
            title="No polls yet"
            sub={isHost ? 'Create a poll to check understanding in real time.' : 'Your host has not run a poll yet.'}
            icon={<BarChart3 size={40} color={theme.colors.muted} />}
          />
        ) : (
          polls.map(poll => (
            <View key={poll.id} style={styles.pollCard}>
              <View style={styles.pollHeader}>
                <Text style={styles.pollQuestion} numberOfLines={2}>{poll.question}</Text>
                <View style={[styles.pollBadge, { backgroundColor: poll.status === 'open' ? theme.colors.green100 : theme.colors.surfaceTertiary }]}>
                  <Text style={[styles.pollBadgeText, { color: poll.status === 'open' ? theme.colors.green600 : theme.colors.muted }]}>
                    {poll.status === 'open' ? 'OPEN' : 'CLOSED'}
                  </Text>
                </View>
              </View>

              {poll.options.map((option, index) => {
                const count = poll.votes[index] || 0;
                const pct = poll.total_votes ? Math.round((count / poll.total_votes) * 100) : 0;
                const chosen = poll.my_vote === index;
                return (
                  <Pressable key={index} onPress={() => vote(poll, index)} disabled={poll.status !== 'open'} style={styles.pollOptionWrap} accessibilityLabel={`(chosen) ? '●' : '○'`} accessibilityRole="button">
                    <View style={styles.pollOptionHeader}>
                      <Text style={[styles.pollOptionText, chosen && styles.pollOptionChosen]}>
                        {chosen ? '\u25CF ' : '\u25CB '}{option}
                      </Text>
                      <Text style={styles.pollOptionPct}>{pct}% ({count})</Text>
                    </View>
                    <ProgressBar value={pct} max={100} height={5} color={chosen ? theme.colors.brandPrimary : theme.colors.brandSecondary} />
                  </Pressable>
                );
              })}

              <View style={styles.pollFooter}>
                <Text style={styles.pollTotal}>{poll.total_votes} vote{poll.total_votes === 1 ? '' : 's'}</Text>
                {isHost && poll.status === 'open' && (
                  <Pressable onPress={() => closePoll(poll.id)} style={styles.closePollBtn} accessibilityLabel="Close poll" accessibilityRole="button">
                    <Text style={styles.closePollText}>Close poll</Text>
                  </Pressable>
                )}
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  pollForm: { backgroundColor: theme.colors.surfaceSecondary, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.colors.border, padding: theme.screen.pad(theme.spacing.lg), gap: theme.spacing.sm },
  pollFormHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pollFormTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.onSurface },
  pollInput: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.sm, paddingHorizontal: theme.screen.pad(theme.spacing.md), paddingVertical: theme.spacing.sm, fontSize: 13, color: theme.colors.onSurface, backgroundColor: theme.colors.surface },
  addOption: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  addOptionText: { fontSize: 12, fontWeight: '700', color: theme.colors.brandPrimary },
  pollCard: { backgroundColor: theme.colors.surfaceSecondary, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.colors.border, padding: theme.screen.pad(theme.spacing.lg), gap: theme.spacing.sm },
  pollHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: theme.spacing.sm },
  pollQuestion: { flex: 1, fontSize: 14, fontWeight: '700', color: theme.colors.onSurface, lineHeight: 19 },
  pollBadge: { paddingHorizontal: theme.screen.pad(8), paddingVertical: 3, borderRadius: theme.radius.sm },
  pollBadgeText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.5 },
  pollOptionWrap: { gap: 4 },
  pollOptionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pollOptionText: { fontSize: 12, color: theme.colors.onSurface, flex: 1 },
  pollOptionChosen: { color: theme.colors.brandPrimary, fontWeight: '700' },
  pollOptionPct: { fontSize: 11, color: theme.colors.muted, fontWeight: '700', marginLeft: theme.spacing.sm },
  pollFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: theme.spacing.xs },
  pollTotal: { fontSize: 11, color: theme.colors.muted },
  closePollBtn: { paddingHorizontal: theme.screen.pad(theme.spacing.md), paddingVertical: 6, borderRadius: theme.radius.sm, backgroundColor: theme.colors.surfaceTertiary, borderWidth: 1, borderColor: theme.colors.border },
  closePollText: { fontSize: 11, fontWeight: '700', color: theme.colors.muted }
});

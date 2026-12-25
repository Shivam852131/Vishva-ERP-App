import { timeOf } from './helpers';
import sharedStyles from './sharedStyles';
import React, { useEffect, useState, useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, ActivityIndicator, Alert } from 'react-native';
import { Send, HelpCircle, ChevronUp, CheckCircle2 } from 'lucide-react-native';
import { api } from '@/src/api';
import type { LiveQuestion } from '@/src/types';
import { theme } from '@/src/theme';
import { Button, EmptyState } from '@/src/ui';
import { subscribeRealtime } from '@/src/realtime/socket';

export default function QAPanel({ sessionId, initial, isHost, enabled }: {
  sessionId: string;
  initial: LiveQuestion[];
  isHost: boolean;
  enabled: boolean;
}) {
  const [questions, setQuestions] = useState<LiveQuestion[]>(initial);
  const [text, setText] = useState('');
  const [anonymous, setAnonymous] = useState(false);
  const [busy, setBusy] = useState(false);
  const [answering, setAnswering] = useState<string | null>(null);
  const [answerText, setAnswerText] = useState('');

  useEffect(() => {
    const offNew = subscribeRealtime<LiveQuestion>('live:question', incoming => {
      setQuestions(prev => (prev.some(q => q.id === incoming.id) ? prev : [incoming, ...prev]));
    });
    const offVote = subscribeRealtime<{ question_id: string; upvotes: number }>('live:question-upvote', payload => {
      setQuestions(prev => prev.map(q => (q.id === payload.question_id ? { ...q, upvotes: payload.upvotes } : q)));
    });
    const offAnswer = subscribeRealtime<{ question_id: string; answer: string }>('live:question-answered', payload => {
      setQuestions(prev => prev.map(q => (q.id === payload.question_id ? { ...q, answer: payload.answer, answered: true } : q)));
    });
    return () => { offNew(); offVote(); offAnswer(); };
  }, []);

  const ask = async () => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    try {
      const created = await api<LiveQuestion>(`/live-classes/${sessionId}/questions`, {
        method: 'POST',
        body: JSON.stringify({ text: body, anonymous }),
      });
      setQuestions(prev => (prev.some(q => q.id === created.id) ? prev : [created, ...prev]));
      setText('');
    } catch (e: any) {
      Alert.alert('Could not post', e?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const upvote = async (question: LiveQuestion) => {
    setQuestions(prev => prev.map(q => (
      q.id === question.id
        ? { ...q, upvoted: !q.upvoted, upvotes: q.upvotes + (q.upvoted ? -1 : 1) }
        : q
    )));
    try {
      await api(`/live-classes/${sessionId}/questions/${question.id}/upvote`, { method: 'POST' });
    } catch {
      setQuestions(prev => prev.map(q => (
        q.id === question.id
          ? { ...q, upvoted: question.upvoted, upvotes: question.upvotes }
          : q
      )));
    }
  };

  const submitAnswer = async (questionId: string) => {
    const body = answerText.trim();
    if (!body) return;
    try {
      await api(`/live-classes/${sessionId}/questions/${questionId}/answer`, {
        method: 'POST',
        body: JSON.stringify({ answer: body }),
      });
      setQuestions(prev => prev.map(q => (q.id === questionId ? { ...q, answer: body, answered: true } : q)));
      setAnswering(null);
      setAnswerText('');
    } catch (e: any) {
      Alert.alert('Could not answer', e?.message || 'Please try again.');
    }
  };

  const sorted = useMemo(() => {
    return [...questions].sort((a, b) => {
      if (a.answered !== b.answered) return a.answered ? 1 : -1;
      return b.upvotes - a.upvotes;
    });
  }, [questions]);

  return (
    <View style={sharedStyles.panelWrap}>
      <ScrollView
        contentContainerStyle={sharedStyles.panelScrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {sorted.length === 0 ? (
          <EmptyState
            title="No questions yet"
            sub="Ask the first one — upvoted questions rise to the top."
            icon={<HelpCircle size={40} color={theme.colors.muted} />}
          />
        ) : (
          sorted.map(question => (
            <View key={question.id} style={styles.qaCard}>
              <View style={styles.qaRow}>
                <Pressable
                  onPress={() => upvote(question)}
                  style={[styles.voteBtn, question.upvoted && styles.voteBtnActive]}
                  accessibilityLabel="Upvote question"
                 accessibilityRole="button">
                  <ChevronUp size={14} color={question.upvoted ? theme.colors.white : theme.colors.brandPrimary} />
                  <Text style={[styles.voteCount, question.upvoted && styles.voteCountActive]}>{question.upvotes}</Text>
                </Pressable>
                <View style={styles.qaContent}>
                  <Text style={styles.qaText}>{question.text}</Text>
                  <Text style={styles.qaMeta}>
                    {question.anonymous ? 'Anonymous' : question.author_name}  \u00B7  {timeOf(question.created_at)}
                  </Text>
                </View>
                {question.answered && <CheckCircle2 size={16} color={theme.colors.success} />}
              </View>

              {question.answer ? (
                <View style={styles.answerBox}>
                  <Text style={styles.answerLabel}>HOST ANSWER</Text>
                  <Text style={styles.answerText}>{question.answer}</Text>
                </View>
              ) : null}

              {isHost && !question.answered && (
                answering === question.id ? (
                  <View style={styles.answerForm}>
                    <TextInput
                      style={styles.answerInput}
                      value={answerText}
                      onChangeText={setAnswerText}
                      placeholder="Type your answer..."
                      placeholderTextColor={theme.colors.muted}
                      multiline
                    />
                    <View style={styles.answerActions}>
                      <Button label="Post" onPress={() => submitAnswer(question.id)} style={{ flex: 1 }} />
                      <Button label="Cancel" variant="secondary" onPress={() => { setAnswering(null); setAnswerText(''); }} style={{ flex: 1 }} />
                    </View>
                  </View>
                ) : (
                  <Pressable onPress={() => setAnswering(question.id)} style={styles.answerLinkWrap} accessibilityLabel="Answer this question" accessibilityRole="button">
                    <Text style={styles.answerLink}>Answer this question</Text>
                  </Pressable>
                )
              )}
            </View>
          ))
        )}
      </ScrollView>

      {enabled ? (
        <View style={sharedStyles.composer}>
          <View style={styles.composerField}>
            <TextInput
              style={sharedStyles.composerInput}
              value={text}
              onChangeText={setText}
              placeholder="Ask a question..."
              placeholderTextColor={theme.colors.muted}
              multiline
            />
            <Pressable onPress={() => setAnonymous(v => !v)} style={styles.anonRow} accessibilityLabel="Toggle anonymous" accessibilityRole="button">
              <View style={[styles.checkbox, anonymous && styles.checkboxOn]}>
                {anonymous && <Text style={styles.checkMark}>\u2713</Text>}
              </View>
              <Text style={styles.anonText}>Anonymous</Text>
            </Pressable>
          </View>
          <Pressable
            onPress={ask}
            disabled={!text.trim() || busy}
            style={[sharedStyles.sendBtn, (!text.trim() || busy) && sharedStyles.sendBtnDisabled]}
            accessibilityLabel="Post question"
           accessibilityRole="button" hitSlop={8}>
            {busy ? <ActivityIndicator color={theme.colors.white} size="small" /> : <Send size={16} color={theme.colors.white} />}
          </Pressable>
        </View>
      ) : (
        <View style={sharedStyles.disabledBar}>
          <Text style={sharedStyles.disabledText}>Q&A is disabled for this class.</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  qaCard: { backgroundColor: theme.colors.surfaceSecondary, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.colors.border, padding: theme.screen.pad(theme.spacing.md), gap: 8 },
  qaRow: { flexDirection: 'row', gap: theme.spacing.sm },
  voteBtn: { alignItems: 'center', justifyContent: 'center', width: 40, paddingVertical: 6, borderRadius: theme.radius.sm, borderWidth: 1, borderColor: theme.colors.brandPrimary, backgroundColor: theme.colors.brandTertiary },
  voteBtnActive: { backgroundColor: theme.colors.brandPrimary },
  voteCount: { fontSize: 11, fontWeight: '800', color: theme.colors.brandPrimary },
  voteCountActive: { color: theme.colors.white },
  qaContent: { flex: 1 },
  qaText: { fontSize: 13, color: theme.colors.onSurface, fontWeight: '600', lineHeight: 18 },
  qaMeta: { fontSize: 11, color: theme.colors.muted, marginTop: 3 },
  answerBox: { backgroundColor: theme.colors.emerald50, borderRadius: theme.radius.sm, padding: theme.screen.pad(theme.spacing.md), gap: 3, borderLeftWidth: 3, borderLeftColor: theme.colors.success },
  answerLabel: { fontSize: 9, fontWeight: '800', color: theme.colors.emerald600, letterSpacing: 0.5 },
  answerText: { fontSize: 12, color: theme.colors.emerald800, lineHeight: 17 },
  answerForm: { gap: 8 },
  answerInput: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.sm, padding: theme.screen.pad(theme.spacing.md), minHeight: 60, textAlignVertical: 'top', fontSize: 12, color: theme.colors.onSurface, backgroundColor: theme.colors.surface },
  answerActions: { flexDirection: 'row', gap: 8 },
  answerLinkWrap: { paddingTop: 4 },
  answerLink: { fontSize: 12, fontWeight: '700', color: theme.colors.brandPrimary },
  composerField: { flex: 1, gap: 6 },
  anonRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  checkbox: { width: 16, height: 16, borderRadius: 4, borderWidth: 1.5, borderColor: theme.colors.border, alignItems: 'center', justifyContent: 'center' },
  checkboxOn: { backgroundColor: theme.colors.brandPrimary, borderColor: theme.colors.brandPrimary },
  checkMark: { color: theme.colors.white, fontSize: 10, fontWeight: '900' },
  anonText: { fontSize: 11, color: theme.colors.muted, fontWeight: '600' }
});

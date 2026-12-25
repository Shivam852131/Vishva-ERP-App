/**
 * exam-prep-practice.tsx
 * Student — Untimed Practice Session
 * One question at a time, immediate answer + explanation shown after selection.
 */
import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, Alert,
  ActivityIndicator, TextInput, Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from '@/src/navigation/router';
import {
  BookOpen, CheckCircle2, XCircle, Lightbulb,
  ChevronRight, ChevronLeft, RotateCcw, Trophy, Bookmark,
  Filter, Brain, AlertTriangle,
} from 'lucide-react-native';
import { api } from '@/src/api';
import type { PracticeSession, PracticeAnswerResult, QuestionDifficulty, EducationLevel } from '@/src/types';
import { theme } from '@/src/theme';
import { AsyncView, PageHeader } from '@/src/ui';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';

type SessionState = 'config' | 'active' | 'complete';
type AnswerState = { selected: number | null; result: PracticeAnswerResult | null };

const DIFFICULTIES: { key: QuestionDifficulty | 'mixed'; label: string }[] = [
  { key: 'mixed', label: 'Mixed' },
  { key: 'easy', label: 'Easy' },
  { key: 'medium', label: 'Medium' },
  { key: 'hard', label: 'Hard' },
];

const COUNTS = [5, 10, 15, 20, 25];

// Matches the backend's EDUCATION_LEVELS. Practice previously hard-coded
// 'college', so school and competitive students could only ever be served
// college-level questions.
const LEVELS: { key: EducationLevel; label: string }[] = [
  { key: 'school', label: 'School' },
  { key: 'college', label: 'College' },
  { key: 'competitive', label: 'Competitive' },
];

export default function ExamPrepPracticeScreen() {
  const params = useLocalSearchParams<{ subject?: string; topic?: string; sessionId?: string }>();
  const [sessionState, setSessionState] = useState<SessionState>('config');
  const [session, setSession] = useState<PracticeSession | null>(null);
  const [sessionId, setSessionId] = useState('');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<AnswerState[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [finalResult, setFinalResult] = useState<any>(null);

  // Config
  const [subject, setSubject] = useState(params.subject || '');
  const [topic, setTopic] = useState(params.topic || '');
  const [difficulty, setDifficulty] = useState<'mixed' | QuestionDifficulty>('mixed');
  const [count, setCount] = useState(10);
  const [level, setLevel] = useState<EducationLevel>('college');
  const [starting, setStarting] = useState(false);

  // Resume an existing session when the caller passes ?sessionId=…
  const [resuming, setResuming] = useState(Boolean(params.sessionId));
  const resumedRef = useRef(false);

  useEffect(() => {
    const sid = params.sessionId;
    if (!sid || resumedRef.current) return;
    resumedRef.current = true;
    let cancelled = false;

    (async () => {
      try {
        const data = await api<any>(`/exam-prep/practice/${sid}`);
        if (cancelled) return;

        if (data.status === 'completed') {
          setFinalResult(data);
          setSessionState('complete');
          return;
        }

        // Rebuild local state from the server's stored ordering. Saved
        // selections are restored WITHOUT feedback: practice reveals the
        // answer at the moment it is chosen, so re-revealing here would both
        // spoil the question and, worse, mark an unreviewed pick as wrong.
        const restored: AnswerState[] = (data.questions || []).map((_: any, i: number) => ({
          selected: data.answers?.[i] ?? data.answers?.[String(i)] ?? null,
          result: null,
        }));
        setSession({
          session_id: data.session_id,
          total_questions: data.total_questions,
          questions: data.questions,
        } as PracticeSession);
        setSessionId(data.session_id);
        setAnswers(restored);
        if (data.subject) setSubject(data.subject);
        if (data.topic) setTopic(data.topic);

        // Jump to the first question that has no saved selection.
        const firstUnanswered = restored.findIndex(a => a.selected === null);
        setCurrentIndex(firstUnanswered === -1 ? 0 : firstUnanswered);
        setSessionState('active');
      } catch (e: any) {
        if (!cancelled) {
          Alert.alert('Could not resume', e.message || 'That practice session is no longer available.');
        }
      } finally {
        if (!cancelled) setResuming(false);
      }
    })();

    return () => { cancelled = true; };
  }, [params.sessionId]);

  const startSession = async () => {
    setStarting(true);
    try {
      // Omitting education_level lets the server fall back to the student's
      // own level rather than forcing 'college' on everyone.
      const body: any = { count, education_level: level };
      if (subject.trim()) body.subject = subject.trim();
      if (topic.trim()) body.topic = topic.trim();
      if (difficulty !== 'mixed') body.difficulty = difficulty;

      const data = await api<PracticeSession>('/exam-prep/practice/start', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setSession(data);
      setSessionId(data.session_id);
      setAnswers(data.questions.map(() => ({ selected: null, result: null })));
      setCurrentIndex(0);
      setSessionState('active');
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Could not start practice session.\nMake sure questions exist for the selected filters.');
    } finally {
      setStarting(false);
    }
  };

  const handleSelectAnswer = async (optionIndex: number) => {
    if (!session || !sessionId) return;
    if (answers[currentIndex]?.selected !== null) return; // already answered

    try {
      const result = await api<PracticeAnswerResult>(`/exam-prep/practice/${sessionId}/answer`, {
        method: 'POST',
        body: JSON.stringify({ index: currentIndex, optionIndex }),
      });
      const newAnswers = [...answers];
      newAnswers[currentIndex] = { selected: optionIndex, result };
      setAnswers(newAnswers);
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to record answer');
    }
  };

  // A selection restored from the server carries no feedback — the session
  // document stores only the chosen option. Re-post that same option to get
  // the explanation; the endpoint is idempotent for an unchanged answer, so
  // this cannot alter the score.
  useEffect(() => {
    if (sessionState !== 'active' || !sessionId) return;
    const a = answers[currentIndex];
    if (!a || a.selected === null || a.result) return;

    let cancelled = false;
    (async () => {
      try {
        const result = await api<PracticeAnswerResult>(`/exam-prep/practice/${sessionId}/answer`, {
          method: 'POST',
          body: JSON.stringify({ index: currentIndex, optionIndex: a.selected }),
        });
        if (cancelled) return;
        setAnswers(prev => {
          const next = [...prev];
          if (next[currentIndex] && !next[currentIndex].result) {
            next[currentIndex] = { selected: next[currentIndex].selected, result };
          }
          return next;
        });
      } catch {
        // Feedback is optional — the pick itself is already stored server-side.
      }
    })();

    return () => { cancelled = true; };
  }, [sessionState, sessionId, currentIndex, answers]);

  const handleSubmit = async () => {
    if (!sessionId) return;
    setSubmitting(true);
    try {
      const result = await api(`/exam-prep/practice/${sessionId}/submit`, { method: 'POST' });
      setFinalResult(result);
      setSessionState('complete');
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to submit session');
    } finally {
      setSubmitting(false);
    }
  };

  const resetAll = () => {
    setSession(null);
    setSessionId('');
    setAnswers([]);
    setCurrentIndex(0);
    setFinalResult(null);
    setSessionState('config');
  };

  const q = session?.questions[currentIndex];
  const currentAnswer = answers[currentIndex];
  // `answered` = a selection exists (possibly restored from the server without
  // feedback). `revealed` = the server has told us whether it was right.
  // Collapsing the two would paint a restored-but-unreviewed pick as wrong.
  const answered = currentAnswer?.selected !== null;
  const result = currentAnswer?.result;
  const revealed = Boolean(result);
  const allAnswered = answers.every(a => a.selected !== null);

  // ── Resuming an existing session ──────────────────────────────
  // AsyncView owns the state: while the saved session is being fetched the
  // bespoke "resuming" markup is passed through as its loading node, so the
  // wording stays byte-for-byte.
  if (resuming) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <PageHeader
          title="Practice Session"
          subtitle="Restoring your progress…"
          tone="dark"
          gradient={[theme.colors.emerald600, theme.colors.emerald800]}
        />
        <AsyncView
          loading
          loadingNode={
            <View style={styles.loadingWrap}>
              <ActivityIndicator size="large" color={theme.colors.brand} />
              <Text style={styles.loadingText}>Loading your saved answers…</Text>
            </View>
          }
        />
      </SafeAreaView>
    );
  }

  // ── Config screen ──────────────────────────────────────────────
  if (sessionState === 'config') {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <PageHeader
          title="Practice Session"
          subtitle="Untimed · Immediate feedback"
          tone="dark"
          gradient={[theme.colors.emerald600, theme.colors.emerald800]}
          rightAction={<Brain size={24} color="rgba(255,255,255,0.7)" />}
        />

        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.configContent}>
          <Animated.View entering={FadeInDown.delay(100)} style={styles.configCard}>
            <Text style={styles.configLabel}>Subject (optional)</Text>
            <TextInput
              style={styles.input}
              value={subject}
              onChangeText={setSubject}
              placeholder="e.g. Mathematics, Physics, History…"
              placeholderTextColor={theme.colors.textSecondary}
            />
          </Animated.View>

          <Animated.View entering={FadeInDown.delay(150)} style={styles.configCard}>
            <Text style={styles.configLabel}>Topic (optional)</Text>
            <TextInput
              style={styles.input}
              value={topic}
              onChangeText={setTopic}
              placeholder="e.g. Trigonometry, Thermodynamics…"
              placeholderTextColor={theme.colors.textSecondary}
            />
          </Animated.View>

          <Animated.View entering={FadeInDown.delay(200)} style={styles.configCard}>
            <Text style={styles.configLabel}>Difficulty</Text>
            <View style={styles.chipRow}>
              {DIFFICULTIES.map(d => (
                <Pressable
                  key={d.key}
                  style={[styles.chip, difficulty === d.key && styles.chipActive]}
                  onPress={() => setDifficulty(d.key)}
                 accessibilityLabel={`d.label`} accessibilityRole="button">
                  <Text style={[styles.chipText, difficulty === d.key && styles.chipTextActive]}>{d.label}</Text>
                </Pressable>
              ))}
            </View>
          </Animated.View>

          <Animated.View entering={FadeInDown.delay(250)} style={styles.configCard}>
            <Text style={styles.configLabel}>Education Level</Text>
            <View style={styles.chipRow}>
              {LEVELS.map(l => (
                <Pressable
                  key={l.key}
                  style={[styles.chip, level === l.key && styles.chipActive]}
                  onPress={() => setLevel(l.key)}
                 accessibilityLabel={`l.label`} accessibilityRole="button">
                  <Text style={[styles.chipText, level === l.key && styles.chipTextActive]}>{l.label}</Text>
                </Pressable>
              ))}
            </View>
          </Animated.View>

          <Animated.View entering={FadeInDown.delay(300)} style={styles.configCard}>
            <Text style={styles.configLabel}>Number of Questions</Text>
            <View style={styles.chipRow}>
              {COUNTS.map(c => (
                <Pressable
                  key={c}
                  style={[styles.chip, count === c && styles.chipActive]}
                  onPress={() => setCount(c)}
                 accessibilityLabel={`c`} accessibilityRole="button">
                  <Text style={[styles.chipText, count === c && styles.chipTextActive]}>{c}</Text>
                </Pressable>
              ))}
            </View>
          </Animated.View>

          <Animated.View entering={FadeInDown.delay(350)}>
            <Pressable
              style={[styles.startBtn, starting && { opacity: 0.6 }]}
              onPress={startSession}
              disabled={starting}
             accessibilityLabel="Start Practice" accessibilityRole="button">
              {starting ? (
                <ActivityIndicator color={theme.colors.white} />
              ) : (
                <>
                  <BookOpen size={18} color={theme.colors.white} />
                  <Text style={styles.startBtnText}>Start Practice</Text>
                </>
              )}
            </Pressable>
          </Animated.View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ── Complete screen ────────────────────────────────────────────
  if (sessionState === 'complete' && finalResult) {
    const pct = finalResult.score_percent;
    const scoreColor = pct >= 80 ? theme.colors.success : pct >= 60 ? theme.colors.warning : theme.colors.error;
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <PageHeader
          title="Session Complete"
          tone="dark"
          gradient={[theme.colors.emerald600, theme.colors.emerald800]}
        />

        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: theme.screen.pad(20) }}>
          <Animated.View entering={ZoomIn} style={styles.scoreCircle}>
            <Text style={[styles.scoreNum, { color: scoreColor }]}>{pct}%</Text>
            <Text style={styles.scoreSub}>{finalResult.correct}/{finalResult.total} correct</Text>
          </Animated.View>

          <Text style={styles.reviewTitle}>Question Review</Text>
          {finalResult.breakdown?.map((item: any, i: number) => (
            <Animated.View key={i} entering={FadeInDown.delay(i * 40)} style={[
              styles.reviewCard,
              { borderLeftColor: item.correct ? theme.colors.success : theme.colors.error, borderLeftWidth: 4 },
            ]}>
              <View style={styles.reviewHeader}>
                {item.correct
                  ? <CheckCircle2 size={14} color={theme.colors.success} />
                  : <XCircle size={14} color={theme.colors.error} />}
                <Text style={styles.reviewQNum}>Q{i + 1}</Text>
                <Text style={[styles.reviewDiff, { color: item.difficulty === 'hard' ? theme.colors.error : item.difficulty === 'medium' ? theme.colors.warning : theme.colors.success }]}>
                  {item.difficulty}
                </Text>
              </View>
              <Text style={styles.reviewQuestion}>{item.question}</Text>
              {!item.correct && item.selected_index !== null && (
                <Text style={styles.reviewWrong}>Your answer: {item.options[item.selected_index]}</Text>
              )}
              <Text style={styles.reviewCorrect}>✓ {item.options[item.correct_index]}</Text>
              {item.explanation ? (
                <View style={styles.explanationBox}>
                  <Lightbulb size={12} color={theme.colors.amber600} />
                  <Text style={styles.explanationText}>{item.explanation}</Text>
                </View>
              ) : null}
            </Animated.View>
          ))}

          <View style={styles.resultActions}>
            <Pressable style={styles.resetBtn} onPress={resetAll} accessibilityLabel="Practice Again" accessibilityRole="button">
              <RotateCcw size={16} color={theme.colors.brand} />
              <Text style={styles.resetBtnText}>Practice Again</Text>
            </Pressable>
            <Pressable style={styles.dashBtn} onPress={() => router.back()} accessibilityLabel="Back to Dashboard" accessibilityRole="button">
              <Text style={styles.dashBtnText}>Back to Dashboard</Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ── Active session ────────────────────────────────────────────
  // No question at this index — the session was emptied or the stored
  // ordering shrank underneath us. Offer a way out instead of a blank screen.
  if (!q) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.loadingWrap}>
          <AlertTriangle size={36} color={theme.colors.textSecondary} />
          <Text style={styles.loadingText}>This question is no longer available.</Text>
          <Pressable style={styles.dashBtn} onPress={() => router.back()} accessibilityLabel="Back to Dashboard" accessibilityRole="button">
            <Text style={styles.dashBtnText}>Back to Dashboard</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }
  const progress = (currentIndex + 1) / (session?.total_questions || 1);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <PageHeader
        title=""
        onBack={() => {
          Alert.alert('Quit Practice?', 'Your answers are saved — you can resume this session later from Practice → Resume.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Quit', style: 'destructive', onPress: resetAll },
          ]);
        }}
        backgroundColor={theme.colors.surface}
        style={{ borderBottomWidth: 1, borderBottomColor: theme.colors.border }}
        rightAction={
          answered ? (
            <Pressable onPress={() => {
              if (Alert.prompt) {
                Alert.prompt('Add Bookmark Note', 'Optional note:', (note) => {
                  api('/exam-prep/bookmarks', {
                    method: 'POST',
                    body: JSON.stringify({ question_id: q.question_id, note }),
                  }).catch(() => {});
                });
              } else {
                api('/exam-prep/bookmarks', {
                  method: 'POST',
                  body: JSON.stringify({ question_id: q.question_id }),
                }).then(() => Alert.alert('Bookmarked!')).catch(() => {});
              }
            }} accessibilityLabel="Add bookmark" accessibilityRole="button" hitSlop={8}>
              <Bookmark size={20} color={theme.colors.brand} />
            </Pressable>
          ) : undefined
        }
      >
        <View style={{ paddingHorizontal: theme.screen.pad(16), paddingBottom: 10 }}>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
          </View>
          <Text style={styles.progressLabel}>
            {currentIndex + 1} / {session?.total_questions}
          </Text>
        </View>
      </PageHeader>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.activeContent}>
        {/* Difficulty chip */}
        <View style={styles.diffChip}>
          <Text style={[styles.diffChipText, {
            color: q.difficulty === 'hard' ? theme.colors.error : q.difficulty === 'medium' ? theme.colors.amber600 : theme.colors.emerald600,
          }]}>
            {q.difficulty}
          </Text>
        </View>

        {/* Question */}
        <Animated.Text key={currentIndex} entering={FadeIn} style={styles.questionText}>
          {q.question}
        </Animated.Text>

        {/* Options */}
        {q.options.map((opt, i) => {
          let optStyle = styles.option;
          let textStyle = styles.optionText;
          let icon = null;

          if (revealed) {
            if (i === result?.correct_index) {
              optStyle = { ...styles.option, ...styles.optionCorrect };
              textStyle = { ...styles.optionText, color: theme.colors.emerald800 };
              icon = <CheckCircle2 size={16} color={theme.colors.success} />;
            } else if (i === currentAnswer?.selected && !result?.correct) {
              optStyle = { ...styles.option, ...styles.optionWrong };
              textStyle = { ...styles.optionText, color: theme.colors.red900 };
              icon = <XCircle size={16} color={theme.colors.error} />;
            }
          }

          return (
            <Pressable
              key={i}
              style={[optStyle, currentAnswer?.selected === i && !revealed && styles.optionSelected]}
              onPress={() => handleSelectAnswer(i)}
              disabled={answered}
             accessibilityLabel={`String.fromCharCode(65 + i)`} accessibilityRole="button">
              <View style={styles.optionLetter}>
                <Text style={styles.optionLetterText}>{String.fromCharCode(65 + i)}</Text>
              </View>
              <Text style={[textStyle, { flex: 1 }]}>{opt}</Text>
              {icon}
            </Pressable>
          );
        })}

        {/* Explanation */}
        {answered && result && (
          <Animated.View entering={FadeInDown} style={[
            styles.explanationCard,
            { borderColor: result.correct ? theme.colors.success : theme.colors.error },
          ]}>
            <View style={styles.explanationHeader}>
              {result.correct
                ? <CheckCircle2 size={18} color={theme.colors.success} />
                : <XCircle size={18} color={theme.colors.error} />}
              <Text style={[styles.explanationResult, { color: result.correct ? theme.colors.success : theme.colors.error }]}>
                {result.correct ? 'Correct!' : 'Incorrect'}
              </Text>
            </View>
            {!result.correct && (
              <Text style={styles.correctAnswer}>
                Correct answer: <Text style={{ fontWeight: '700' }}>{result.correct_option}</Text>
              </Text>
            )}
            {result.explanation ? (
              <View style={styles.explanationRow}>
                <Lightbulb size={14} color={theme.colors.amber600} />
                <Text style={styles.explanationText}>{result.explanation}</Text>
              </View>
            ) : null}
          </Animated.View>
        )}
      </ScrollView>

      {/* Bottom navigation */}
      <View style={styles.bottomNav}>
        <Pressable
          style={[styles.navBtn, currentIndex === 0 && { opacity: 0.4 }]}
          onPress={() => setCurrentIndex(i => Math.max(0, i - 1))}
          disabled={currentIndex === 0}
         accessibilityLabel="Prev" accessibilityRole="button">
          <ChevronLeft size={20} color={theme.colors.text} />
          <Text style={styles.navBtnText}>Prev</Text>
        </Pressable>

        {currentIndex < (session?.total_questions || 1) - 1 ? (
          <Pressable
            style={styles.nextBtn}
            onPress={() => setCurrentIndex(i => i + 1)}
           accessibilityLabel="Next" accessibilityRole="button">
            <Text style={styles.nextBtnText}>Next</Text>
            <ChevronRight size={20} color={theme.colors.white} />
          </Pressable>
        ) : (
          <Pressable
            style={[styles.submitBtn, submitting && { opacity: 0.6 }]}
            onPress={handleSubmit}
            disabled={submitting}
           accessibilityLabel="Finish & Review" accessibilityRole="button">
            {submitting
              ? <ActivityIndicator color={theme.colors.white} size="small" />
              : <>
                  <Trophy size={16} color={theme.colors.white} />
                  <Text style={styles.nextBtnText}>Finish & Review</Text>
                </>
            }
          </Pressable>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg },

  configContent: { padding: theme.screen.pad(20), gap: 16 },
  configCard: { backgroundColor: theme.colors.surface, borderRadius: 12, padding: theme.screen.pad(14), borderWidth: 1, borderColor: theme.colors.border },
  configLabel: { fontSize: 13, fontWeight: '600', color: theme.colors.text, marginBottom: 10 },
  input: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, paddingHorizontal: theme.screen.pad(12), paddingVertical: 10, fontSize: 14, color: theme.colors.text, backgroundColor: theme.colors.bg },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: theme.screen.pad(14), paddingVertical: 7, borderRadius: 20, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.bg },
  chipActive: { backgroundColor: theme.colors.brand, borderColor: theme.colors.brand },
  chipText: { fontSize: 13, fontWeight: '600', color: theme.colors.textSecondary },
  chipTextActive: { color: theme.colors.white },
  startBtn: { backgroundColor: theme.colors.emerald600, borderRadius: 12, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 8 },
  startBtnText: { color: theme.colors.white, fontSize: 16, fontWeight: '700' },

  progressTrack: { height: 5, backgroundColor: theme.colors.surfaceTertiary, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: theme.colors.emerald600, borderRadius: 3 },
  progressLabel: { fontSize: 10, color: theme.colors.textSecondary, marginTop: 3, textAlign: 'right' },

  activeContent: { padding: theme.screen.pad(20), gap: 12 },
  diffChip: { alignSelf: 'flex-start', paddingHorizontal: theme.screen.pad(10), paddingVertical: 4, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary },
  diffChipText: { fontSize: 11, fontWeight: '700', textTransform: 'capitalize' },
  questionText: { fontSize: 16, fontWeight: '600', color: theme.colors.text, lineHeight: 24 },

  option: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.surface, borderRadius: 10, padding: theme.screen.pad(14), borderWidth: 1.5, borderColor: theme.colors.border, gap: 10 },
  optionSelected: { borderColor: theme.colors.brand, backgroundColor: theme.colors.blue50 },

  // Resume loading
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: theme.screen.pad(32) },
  loadingText: { fontSize: 14, color: theme.colors.textSecondary, textAlign: 'center' },
  optionCorrect: { borderColor: theme.colors.success, backgroundColor: theme.colors.green50 },
  optionWrong: { borderColor: theme.colors.error, backgroundColor: theme.colors.red50 },
  optionLetter: { width: 26, height: 26, borderRadius: 13, backgroundColor: theme.colors.surfaceSecondary, justifyContent: 'center', alignItems: 'center' },
  optionLetterText: { fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary },
  optionText: { fontSize: 14, color: theme.colors.text, lineHeight: 20 },

  explanationCard: { borderRadius: 12, padding: theme.screen.pad(14), borderWidth: 2, backgroundColor: theme.colors.surface, gap: 8 },
  explanationHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  explanationResult: { fontSize: 15, fontWeight: '700' },
  correctAnswer: { fontSize: 13, color: theme.colors.textSecondary },
  explanationRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  explanationText: { fontSize: 13, color: theme.colors.textSecondary, lineHeight: 19, flex: 1 },

  bottomNav: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: theme.screen.pad(16), paddingVertical: 12, backgroundColor: theme.colors.surface, borderTopWidth: 1, borderTopColor: theme.colors.border, gap: 12 },
  navBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: theme.screen.pad(14), paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border },
  navBtnText: { fontSize: 14, fontWeight: '600', color: theme.colors.text },
  nextBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: theme.colors.brand, borderRadius: 10, paddingVertical: 12 },
  submitBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: theme.colors.emerald600, borderRadius: 10, paddingVertical: 12 },
  nextBtnText: { color: theme.colors.white, fontWeight: '700', fontSize: 15 },

  // Complete screen
  scoreCircle: { alignItems: 'center', padding: theme.screen.pad(30), backgroundColor: theme.colors.surface, borderRadius: 16, marginBottom: 20, borderWidth: 1, borderColor: theme.colors.border },
  scoreNum: { fontSize: 52, fontWeight: '900' },
  scoreSub: { fontSize: 14, color: theme.colors.textSecondary, marginTop: 4 },
  reviewTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.text, marginBottom: 12 },
  reviewCard: { backgroundColor: theme.colors.surface, borderRadius: 12, padding: theme.screen.pad(14), marginBottom: 10, borderWidth: 1, borderColor: theme.colors.border },
  reviewHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  reviewQNum: { fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary },
  reviewDiff: { fontSize: 11, fontWeight: '600', textTransform: 'capitalize', marginLeft: 'auto' },
  reviewQuestion: { fontSize: 13, fontWeight: '600', color: theme.colors.text, marginBottom: 6, lineHeight: 18 },
  reviewWrong: { fontSize: 12, color: theme.colors.error, marginBottom: 2 },
  reviewCorrect: { fontSize: 12, color: theme.colors.success, fontWeight: '600' },
  explanationBox: { flexDirection: 'row', gap: 6, marginTop: 6, alignItems: 'flex-start' },
  resultActions: { flexDirection: 'row', gap: 12, marginTop: 20 },
  resetBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1.5, borderColor: theme.colors.brand, borderRadius: 10, paddingVertical: 12 },
  resetBtnText: { color: theme.colors.brand, fontWeight: '700', fontSize: 14 },
  dashBtn: { flex: 1, backgroundColor: theme.colors.brand, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  dashBtnText: { color: theme.colors.white, fontWeight: '700', fontSize: 14 },
});

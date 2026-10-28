import { theme } from '@/src/theme';
import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, TextInput, Modal } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Camera, CheckCircle2, CircleDot, CirclePlus, FileImage, FileText, Files, List, Pencil, Trash2, X } from 'lucide-react-native';
import { AsyncView, PageHeader } from '@/src/ui';
import * as ImagePicker from '@/src/native/image-picker';
import { useFetch, useMutate } from '../../src/hooks/useFetch';
import { confirmDestructive } from '@/src/utils/confirm';

type Question = {
  id: string; subject: string; unit: string; chapter: string;
  question_text: string; question_type: string; options: string[];
  correct_answer: string; difficulty: string; marks: number; image_url?: string;
};

type GeneratedExam = {
  id: string; title: string; subject: string; total_questions: number;
  total_marks: number; difficulty: string; created_at: string; created_by_name: string;
};

/** Icon for a question's type: MCQ → radio, true/false → check, short answer → pencil. */
function TypeIcon({ type, size = 12, color }: { type: string; size?: number; color?: string }) {
  const Icon = type === 'mcq' ? CircleDot : type === 'true_false' ? CheckCircle2 : Pencil;
  return <Icon size={size} color={color} />;
}

/** Rich empty state — icon in a soft badge, title, sub, and a hint line. */
function EmptyBlock({ Icon, title, sub, hint }: { Icon: React.ElementType; title: string; sub: string; hint?: string }) {
  return (
    <View style={styles.emptyWrap}>
      <View style={styles.emptyIconBox}>
        <Icon size={30} color={theme.colors.brandPrimary} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptySub}>{sub}</Text>
      {hint ? <Text style={styles.emptyHint}>{hint}</Text> : null}
    </View>
  );
}

export default function ExamGeneratorScreen() {
  const [tab, setTab] = useState<'bank' | 'generate' | 'generated'>('bank');
  const { data: subjects, loading: loadingSubjects, error: errorSubjects, refresh: refreshSubjects } = useFetch<string[]>('/question-bank/subjects');
  const { data: questions, loading: loadingQuestions, error: errorQuestions, refresh: refreshQ } = useFetch<Question[]>('/question-bank');
  const { data: exams, loading: loadingExams, error: errorExams, refresh: refreshE } = useFetch<GeneratedExam[]>('/generated-exams');
  const { data: stats } = useFetch<any>('/question-bank/stats');
  const { mutate } = useMutate<any>();

  const [addModal, setAddModal] = useState(false);
  const [newQ, setNewQ] = useState({ subject: '', unit: 'Unit 1', chapter: 'Chapter 1', question_text: '', question_type: 'mcq', options: ['', '', '', ''], correct_answer: '', difficulty: 'medium', marks: 1, image_base64: '' });
  const [genForm, setGenForm] = useState({ subject: '', units: [] as string[], chapters: [] as string[], difficulty: 'mixed', total_questions: 50, total_marks: 100, title: '', instructions: '' });
  const [generating, setGenerating] = useState(false);
  const [generatedExam, setGeneratedExam] = useState<any>(null);
  const [filterSubject, setFilterSubject] = useState('');

  const filteredQuestions = (questions || []).filter((q) => {
    if (filterSubject && q.subject !== filterSubject) return false;
    return true;
  });

  const handleAddQuestion = async () => {
    if (!newQ.question_text.trim() && !newQ.image_base64) return Alert.alert('Error', 'Enter question text or attach a photo');
    if (!newQ.subject.trim()) return Alert.alert('Error', 'Enter subject');
    try {
      await mutate('/question-bank', {
        method: 'POST',
        body: JSON.stringify({
          ...newQ,
          question_text: newQ.question_text.trim() || '[Photo Question - Edit to add text]',
          question_type: newQ.image_base64 && !newQ.question_text.trim() ? 'subjective' : newQ.question_type,
        }),
      });
      Alert.alert('Added!', 'Question added to bank');
      setAddModal(false);
      setNewQ({ subject: '', unit: 'Unit 1', chapter: 'Chapter 1', question_text: '', question_type: 'mcq', options: ['', '', '', ''], correct_answer: '', difficulty: 'medium', marks: 1, image_base64: '' });
      refreshQ();
    } catch (e: any) { Alert.alert('Error', e.message); }
  };

  const pickQuestionPhoto = async (source: 'camera' | 'library') => {
    try {
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) return Alert.alert('Permission required', 'Camera access is needed to capture a question photo.');
      }
      const res = source === 'camera'
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], base64: true, quality: 0.5, allowsEditing: true })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], base64: true, quality: 0.5, allowsEditing: true });
      const asset = res.assets?.[0];
      if (!res.canceled && asset?.base64) {
        setNewQ((q) => ({ ...q, image_base64: asset.base64 || '', question_type: 'subjective', marks: q.marks || 5 }));
        Alert.alert('Photo attached', 'The image will be saved with this question. Add/edit the text if needed.');
      }
    } catch (e: any) {
      Alert.alert('Photo failed', e.message || 'Could not attach photo');
    }
  };

  const handleDeleteQuestion = async (id: string) => {
    confirmDestructive({
      title: 'Delete',
      message: 'Remove this question?',
      onConfirm: async () => {
        try {
          await mutate(`/question-bank/${id}`, { method: 'DELETE' });
          refreshQ();
        } catch (e: any) {
          Alert.alert('Error', e?.message || 'Could not delete question');
        }
      },
    });
  };

  const handleGenerate = async () => {
    if (!genForm.subject) return Alert.alert('Error', 'Select a subject');
    setGenerating(true);
    try {
      const exam = await mutate('/exams/generate', {
        method: 'POST',
        body: JSON.stringify(genForm),
      });
      setGeneratedExam(exam);
      Alert.alert('Generated!', `Exam with ${exam.total_questions} questions (${exam.total_marks} marks)`);
      refreshE();
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setGenerating(false); }
  };

  const getDiffColor = (d: string) => d === 'easy' ? theme.colors.success : d === 'hard' ? theme.colors.error : theme.colors.warning;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <PageHeader
        title="Exam Generator"
        subtitle="Build your question bank and papers"
        tone="dark"
        backgroundColor={theme.colors.surfaceInverse}
        testID="back-btn"
      />

      <View style={styles.statsRow}>
        <View style={styles.statBox}>
          <Text style={styles.statNum}>{stats?.total || 0}</Text>
          <Text style={styles.statLabel}>Questions</Text>
        </View>
        <View style={styles.statBox}>
          <Text style={styles.statNum}>{stats?.subjects?.length || 0}</Text>
          <Text style={styles.statLabel}>Subjects</Text>
        </View>
        <View style={styles.statBox}>
          <Text style={styles.statNum}>{exams?.length || 0}</Text>
          <Text style={styles.statLabel}>Generated</Text>
        </View>
      </View>

      <View style={styles.tabBar}>
        {[{ key: 'bank' as const, icon: List, label: 'Question Bank' },
          { key: 'generate' as const, icon: FileText, label: 'Generate' },
          { key: 'generated' as const, icon: List, label: 'Generated' }].map((t) => (
          <TouchableOpacity key={t.key} style={[styles.tabBtn, tab === t.key && styles.tabBtnActive]} onPress={() => setTab(t.key)} accessibilityLabel={`t.label`} accessibilityRole="button">
            <t.icon size={18} color={tab === t.key ? theme.colors.brandPrimary : theme.colors.muted} />
            <Text style={[styles.tabText, tab === t.key && styles.tabTextActive]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {tab === 'bank' && (
        <View style={{ flex: 1 }}>
          <View style={styles.filterRow}>
            <TouchableOpacity style={styles.filterBtn} onPress={() => setFilterSubject('')} accessibilityLabel="All" accessibilityRole="button">
              <Text style={[styles.filterText, !filterSubject && styles.filterTextActive]}>All</Text>
            </TouchableOpacity>
            {(subjects || []).map((s) => (
              <TouchableOpacity key={s} style={[styles.filterBtn, filterSubject === s && styles.filterBtnActive]} onPress={() => setFilterSubject(s)} accessibilityLabel={`s`} accessibilityRole="button">
                <Text style={[styles.filterText, filterSubject === s && styles.filterTextActive]}>{s}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity style={styles.addBtn} onPress={() => setAddModal(true)} accessibilityLabel="Add question" accessibilityRole="button" hitSlop={8}>
              <CirclePlus size={32} color={theme.colors.brandPrimary} />
            </TouchableOpacity>
          </View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 20 }}>
            <AsyncView
              loading={loadingQuestions && !questions}
              error={errorQuestions}
              onRetry={refreshQ}
              empty={!loadingQuestions && !errorQuestions && filteredQuestions.length === 0}
              emptyNode={
                <EmptyBlock
                  Icon={FileText}
                  title="No questions yet"
                  sub={filterSubject ? `Your bank has no ${filterSubject} questions.` : 'Start building your question bank.'}
                  hint="Tap the + button to add your first question."
                />
              }
            >
            {filteredQuestions.map((q) => (
              <View key={q.id} style={styles.qCard}>
                <View style={styles.qHeader}>
                  <View style={[styles.diffBadge, { backgroundColor: getDiffColor(q.difficulty) + '20' }]}>
                    <Text style={[styles.diffText, { color: getDiffColor(q.difficulty) }]}>{q.difficulty.toUpperCase()}</Text>
                  </View>
                  <Text style={styles.qMarks}>{q.marks} marks</Text>
                  <TouchableOpacity onPress={() => handleDeleteQuestion(q.id)} accessibilityLabel="Delete question" accessibilityRole="button" hitSlop={8}>
                    <Trash2 size={18} color={theme.colors.error} />
                  </TouchableOpacity>
                </View>
                <Text style={styles.qText} numberOfLines={3}>{q.question_text}</Text>
                <View style={styles.qMeta}>
                  <Text style={styles.qMetaText}>{q.subject}</Text>
                  <Text style={styles.qDot}>·</Text>
                  <Text style={styles.qMetaText}>{q.unit}</Text>
                  <Text style={styles.qDot}>·</Text>
                  <TypeIcon type={q.question_type} size={12} color={theme.colors.slate400} />
                <Text style={styles.qMetaText}>{q.question_type}</Text>
                  {q.image_url ? <Text style={styles.qMetaText}>· photo</Text> : null}
                </View>
                {q.options?.length > 0 && (
                  <View style={styles.optionsPreview}>
                    {q.options.slice(0, 4).map((opt, i) => (
                      <Text key={i} style={styles.optionText}>{String.fromCharCode(65 + i)}. {opt}</Text>
                    ))}
                  </View>
                )}
              </View>
              ))}
            </AsyncView>
          </ScrollView>
        </View>
      )}

      {tab === 'generate' && (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: theme.screen.pad(16) }}>
          <Text style={styles.sectionTitle}>Generate Exam Paper</Text>
          <Text style={styles.sectionSub}>Select parameters and generate a PDF-ready exam</Text>

          <Text style={styles.label}>Subject *</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
            <AsyncView
              loading={loadingSubjects && !subjects}
              error={errorSubjects}
              onRetry={refreshSubjects}
            >
            {(subjects || []).map((s) => (
              <TouchableOpacity key={s} style={[styles.chip, genForm.subject === s && styles.chipActive]} onPress={() => setGenForm({ ...genForm, subject: s })} accessibilityLabel={`s`} accessibilityRole="button">
                <Text style={[styles.chipText, genForm.subject === s && styles.chipTextActive]}>{s}</Text>
              </TouchableOpacity>
            ))}
            </AsyncView>
          </ScrollView>

          <Text style={styles.label}>Difficulty</Text>
          <View style={styles.diffRow}>
            {['mixed', 'easy', 'medium', 'hard'].map((d) => (
              <TouchableOpacity key={d} style={[styles.diffBtn, genForm.difficulty === d && styles.diffBtnActive]} onPress={() => setGenForm({ ...genForm, difficulty: d })} accessibilityLabel={`d`} accessibilityRole="button">
                <Text style={[styles.diffBtnText, genForm.difficulty === d && styles.diffBtnTextActive]}>{d}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>Number of Questions</Text>
          <TextInput style={styles.input} value={String(genForm.total_questions)} onChangeText={(t) => setGenForm({ ...genForm, total_questions: parseInt(t) || 0 })} keyboardType="numeric" placeholder="50" placeholderTextColor={theme.colors.slate600} />

          <Text style={styles.label}>Total Marks</Text>
          <TextInput style={styles.input} value={String(genForm.total_marks)} onChangeText={(t) => setGenForm({ ...genForm, total_marks: parseInt(t) || 0 })} keyboardType="numeric" placeholder="100" placeholderTextColor={theme.colors.slate600} />

          <Text style={styles.label}>Exam Title</Text>
          <TextInput style={styles.input} value={genForm.title} onChangeText={(t) => setGenForm({ ...genForm, title: t })} placeholder="e.g. Mid-Term Examination" placeholderTextColor={theme.colors.slate600} />

          <Text style={styles.label}>Instructions</Text>
          <TextInput style={[styles.input, { height: 80, textAlignVertical: 'top' }]} value={genForm.instructions} onChangeText={(t) => setGenForm({ ...genForm, instructions: t })} multiline placeholder="Answer all questions..." placeholderTextColor={theme.colors.slate600} />

          <TouchableOpacity style={[styles.generateBtn, generating && { opacity: 0.6 }]} onPress={handleGenerate} disabled={generating} accessibilityLabel="Generate Exam Paper" accessibilityRole="button">
            {generating ? <ActivityIndicator color={theme.colors.white} /> : (
              <>
                <FileText size={20} color={theme.colors.white} />
                <Text style={styles.generateBtnText}>Generate Exam Paper</Text>
              </>
            )}
          </TouchableOpacity>

          {generatedExam && (
            <View style={styles.resultCard}>
              <CheckCircle2 size={32} color={theme.colors.success} />
              <View style={{ marginLeft: 12, flex: 1 }}>
                <Text style={styles.resultTitle}>{generatedExam.title}</Text>
                <Text style={styles.resultMeta}>{generatedExam.total_questions} questions · {generatedExam.total_marks} marks · {generatedExam.difficulty}</Text>
              </View>
            </View>
          )}
        </ScrollView>
      )}

      {tab === 'generated' && (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: theme.screen.pad(16) }}>
          <AsyncView
            loading={loadingExams && !exams}
            error={errorExams}
            onRetry={refreshE}
            empty={!loadingExams && !errorExams && (!exams || exams.length === 0)}
            emptyNode={
              <EmptyBlock
                Icon={Files}
                title="No exams generated yet"
                sub="Generate a paper from your question bank."
                hint="Open the Generate tab to create one."
              />
            }
          >
          {(exams || []).map((exam) => (
            <View key={exam.id} style={styles.examCard}>
              <View style={styles.examHeader}>
                <FileText size={24} color={theme.colors.brandPrimary} />
                <View style={{ marginLeft: 12, flex: 1 }}>
                  <Text style={styles.examTitle}>{exam.title}</Text>
                  <Text style={styles.examMeta}>{exam.subject} · {exam.total_questions} Q · {exam.total_marks} marks</Text>
                </View>
              </View>
              <View style={styles.examFooter}>
                <Text style={styles.examDate}>By {exam.created_by_name}</Text>
                <Text style={styles.examDate}>{new Date(exam.created_at).toLocaleDateString()}</Text>
              </View>
            </View>
          ))}
          </AsyncView>
        </ScrollView>
      )}

      <Modal visible={addModal} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Question</Text>
              <TouchableOpacity onPress={() => setAddModal(false)} accessibilityLabel="Close" accessibilityRole="button" hitSlop={8}>
                <X size={24} color={theme.colors.slate400} />
              </TouchableOpacity>
            </View>
            <ScrollView>
              <Text style={styles.label}>Subject *</Text>
              <TextInput style={styles.input} value={newQ.subject} onChangeText={(t) => setNewQ({ ...newQ, subject: t })} placeholder="e.g. Mathematics" placeholderTextColor={theme.colors.slate600} />

              <Text style={styles.label}>Unit</Text>
              <TextInput style={styles.input} value={newQ.unit} onChangeText={(t) => setNewQ({ ...newQ, unit: t })} placeholder="Unit 1" placeholderTextColor={theme.colors.slate600} />

              <Text style={styles.label}>Chapter</Text>
              <TextInput style={styles.input} value={newQ.chapter} onChangeText={(t) => setNewQ({ ...newQ, chapter: t })} placeholder="Chapter 1" placeholderTextColor={theme.colors.slate600} />

              <Text style={styles.label}>Question Type</Text>
              <View style={styles.typeRow}>
                {['mcq', 'true_false', 'short_answer', 'long_answer'].map((t) => (
                  <TouchableOpacity key={t} style={[styles.typeBtn, newQ.question_type === t && styles.typeBtnActive]} onPress={() => setNewQ({ ...newQ, question_type: t })} accessibilityLabel={`t.replace('_', ' ')`} accessibilityRole="button">
                    <Text style={[styles.typeBtnText, newQ.question_type === t && styles.typeBtnTextActive]}>{t.replace('_', ' ')}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.label}>Question Text *</Text>
              <TextInput style={[styles.input, { height: 80, textAlignVertical: 'top' }]} value={newQ.question_text} onChangeText={(t) => setNewQ({ ...newQ, question_text: t })} multiline placeholder="Enter the question..." placeholderTextColor={theme.colors.slate600} />

              <Text style={styles.label}>Attach Question Photo</Text>
              <View style={styles.photoRow}>
                <TouchableOpacity style={styles.photoBtn} onPress={() => pickQuestionPhoto('camera')} accessibilityLabel="Camera" accessibilityRole="button">
                  <Camera size={18} color={theme.colors.white} />
                  <Text style={styles.photoBtnText}>Camera</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.photoBtn} onPress={() => pickQuestionPhoto('library')} accessibilityLabel="Gallery" accessibilityRole="button">
                  <FileImage size={18} color={theme.colors.white} />
                  <Text style={styles.photoBtnText}>Gallery</Text>
                </TouchableOpacity>
              </View>
              {newQ.image_base64 ? (
                <View style={styles.photoAttached}>
                  <CheckCircle2 size={16} color={theme.colors.success} />
                  <Text style={styles.photoAttachedText}>Photo attached</Text>
                  <TouchableOpacity onPress={() => setNewQ({ ...newQ, image_base64: '' })} accessibilityLabel="Remove" accessibilityRole="button">
                    <Text style={styles.removePhotoText}>Remove</Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {newQ.question_type === 'mcq' && (
                <>
                  <Text style={styles.label}>Options (4)</Text>
                  {newQ.options.map((opt, i) => (
                    <TextInput key={i} style={styles.input} value={opt} onChangeText={(t) => { const opts = [...newQ.options]; opts[i] = t; setNewQ({ ...newQ, options: opts }); }} placeholder={`Option ${String.fromCharCode(65 + i)}`} placeholderTextColor={theme.colors.slate600} />
                  ))}
                  <Text style={styles.label}>Correct Answer</Text>
                  <TextInput style={styles.input} value={newQ.correct_answer} onChangeText={(t) => setNewQ({ ...newQ, correct_answer: t })} placeholder="e.g. A" placeholderTextColor={theme.colors.slate600} />
                </>
              )}

              <Text style={styles.label}>Difficulty</Text>
              <View style={styles.diffRow}>
                {['easy', 'medium', 'hard'].map((d) => (
                  <TouchableOpacity key={d} style={[styles.diffBtn, newQ.difficulty === d && styles.diffBtnActive]} onPress={() => setNewQ({ ...newQ, difficulty: d })} accessibilityLabel={`d`} accessibilityRole="button">
                    <Text style={[styles.diffBtnText, newQ.difficulty === d && styles.diffBtnTextActive]}>{d}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.label}>Marks</Text>
              <TextInput style={styles.input} value={String(newQ.marks)} onChangeText={(t) => setNewQ({ ...newQ, marks: parseInt(t) || 1 })} keyboardType="numeric" placeholder="1" placeholderTextColor={theme.colors.slate600} />

              <TouchableOpacity style={styles.saveBtn} onPress={handleAddQuestion} accessibilityLabel="Add to Question Bank" accessibilityRole="button">
                <CirclePlus size={20} color={theme.colors.white} />
                <Text style={styles.saveBtnText}>Add to Question Bank</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.surfaceInverse },
  statsRow: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: theme.screen.pad(16), marginBottom: 12 },
  statBox: { alignItems: 'center', backgroundColor: theme.colors.slate800, paddingVertical: 12, paddingHorizontal: theme.screen.pad(20), borderRadius: 12 },
  statNum: { color: theme.colors.brandPrimary, fontSize: 22, fontWeight: '800' },
  statLabel: { color: theme.colors.slate400, fontSize: 11, marginTop: 2 },
  tabBar: { flexDirection: 'row', paddingHorizontal: theme.screen.pad(12), marginBottom: 8, gap: 6 },
  tabBtn: { flex: 1, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, paddingVertical: 8, paddingHorizontal: theme.screen.pad(2), borderRadius: 10, backgroundColor: theme.colors.slate800 },
  tabBtnActive: { backgroundColor: theme.colors.indigo950, borderWidth: 1, borderColor: theme.colors.brandPrimary },
  tabText: { color: theme.colors.muted, fontSize: 10, fontWeight: '700', textAlign: 'center' },
  tabTextActive: { color: theme.colors.brandPrimary },
  filterRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: theme.screen.pad(12), paddingVertical: 8, gap: 6, flexWrap: 'wrap' },
  filterBtn: { paddingHorizontal: theme.screen.pad(12), paddingVertical: 6, borderRadius: 16, backgroundColor: theme.colors.slate800 },
  filterBtnActive: { backgroundColor: theme.colors.brandPrimary },
  filterText: { color: theme.colors.slate400, fontSize: 11, fontWeight: '600' },
  filterTextActive: { color: theme.colors.white },
  addBtn: { marginLeft: 'auto' },
  qCard: { backgroundColor: theme.colors.slate800, marginHorizontal: 12, marginBottom: 8, padding: theme.screen.pad(14), borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)' },
  qHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 8, gap: 8 },
  diffBadge: { paddingHorizontal: theme.screen.pad(8), paddingVertical: 2, borderRadius: 6 },
  diffText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.5 },
  qMarks: { color: theme.colors.slate400, fontSize: 11, fontWeight: '600' },
  qText: { color: theme.colors.slate200, fontSize: 13, lineHeight: 18 },
  qMeta: { flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 6 },
  qMetaText: { color: theme.colors.muted, fontSize: 11 },
  qDot: { color: theme.colors.slate600, fontSize: 11 },
  optionsPreview: { marginTop: 8, gap: 2 },
  optionText: { color: theme.colors.slate400, fontSize: 11, paddingLeft: theme.screen.pad(4) },
  emptyWrap: { alignItems: 'center', paddingTop: 48, paddingHorizontal: theme.screen.pad(32), gap: 6 },
  emptyIconBox: { width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(99,102,241,0.12)', alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  emptyTitle: { color: theme.colors.slate200, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  emptySub: { color: theme.colors.slate400, fontSize: 13, textAlign: 'center', lineHeight: 19 },
  emptyHint: { color: theme.colors.brandPrimary, fontSize: 12, fontWeight: '600', textAlign: 'center', marginTop: 6 },
  sectionTitle: { color: theme.colors.white, fontSize: 20, fontWeight: '700', marginBottom: 4 },
  sectionSub: { color: theme.colors.slate400, fontSize: 12, marginBottom: 20 },
  label: { color: theme.colors.slate400, fontSize: 12, fontWeight: '600', marginBottom: 6, marginTop: 12 },
  input: { backgroundColor: theme.colors.slate800, borderRadius: 10, padding: theme.screen.pad(12), color: theme.colors.slate200, fontSize: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', marginBottom: 4 },
  chip: { paddingHorizontal: theme.screen.pad(14), paddingVertical: 8, borderRadius: 20, backgroundColor: theme.colors.slate800, marginRight: 8 },
  chipActive: { backgroundColor: theme.colors.brandPrimary },
  chipText: { color: theme.colors.slate400, fontSize: 12, fontWeight: '600' },
  chipTextActive: { color: theme.colors.white },
  diffRow: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  diffBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, backgroundColor: theme.colors.slate800, alignItems: 'center' },
  diffBtnActive: { backgroundColor: theme.colors.brandPrimary },
  diffBtnText: { color: theme.colors.slate400, fontSize: 12, fontWeight: '600' },
  diffBtnTextActive: { color: theme.colors.white },
  typeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 4 },
  typeBtn: { paddingHorizontal: theme.screen.pad(12), paddingVertical: 8, borderRadius: 8, backgroundColor: theme.colors.slate800 },
  typeBtnActive: { backgroundColor: theme.colors.brandPrimary },
  typeBtnText: { color: theme.colors.slate400, fontSize: 11, fontWeight: '600', textTransform: 'capitalize' },
  typeBtnTextActive: { color: theme.colors.white },
  generateBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.brandPrimary, paddingVertical: 16, borderRadius: 12, marginTop: 20, gap: 8 },
  generateBtnText: { color: theme.colors.white, fontSize: 16, fontWeight: '700' },
  resultCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(16,185,129,0.15)', padding: theme.screen.pad(16), borderRadius: 12, marginTop: 16, borderWidth: 1, borderColor: 'rgba(16,185,129,0.3)' },
  resultTitle: { color: theme.colors.success, fontSize: 15, fontWeight: '700' },
  resultMeta: { color: theme.colors.slate400, fontSize: 12, marginTop: 2 },
  examCard: { backgroundColor: theme.colors.slate800, padding: theme.screen.pad(16), borderRadius: 12, marginBottom: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)' },
  examHeader: { flexDirection: 'row', alignItems: 'center' },
  examTitle: { color: theme.colors.white, fontSize: 15, fontWeight: '700' },
  examMeta: { color: theme.colors.slate400, fontSize: 12, marginTop: 2 },
  examFooter: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.05)' },
  examDate: { color: theme.colors.muted, fontSize: 11 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: theme.colors.slate800, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '85%', padding: theme.screen.pad(20) },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  modalTitle: { color: theme.colors.white, fontSize: 18, fontWeight: '700' },
  saveBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.success, paddingVertical: 14, borderRadius: 12, marginTop: 16, gap: 8, marginBottom: 40 },
  saveBtnText: { color: theme.colors.white, fontSize: 15, fontWeight: '700' },
  photoRow: { flexDirection: 'row', gap: 8 },
  photoBtn: { flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.slate700, borderRadius: 10, paddingVertical: 12 },
  photoBtnText: { color: theme.colors.white, fontSize: 12, fontWeight: '700' },
  photoAttached: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(16,185,129,0.12)', padding: theme.screen.pad(10), borderRadius: 10, marginTop: 8 },
  photoAttachedText: { color: theme.colors.success, fontSize: 12, fontWeight: '700', flex: 1 },
  removePhotoText: { color: theme.colors.error, fontSize: 12, fontWeight: '700' },
});

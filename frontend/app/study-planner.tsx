import React, { useState, useRef, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, Animated } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '@/src/theme';
import { AsyncView, Card, SectionTitle, GradientButton, PageHeader } from '@/src/ui';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import {
  Sparkles, CalendarCheck, Check, Clock, Target, BookOpen,
  ChevronRight, Plus, Trash2, RotateCcw, CheckCircle,
} from 'lucide-react-native';
import { useFetch } from '@/src/hooks/useFetch';

type PlanTask = { time: string; task: string; course: string; done: boolean };
type PlanDay = { day: string; focus: string; tasks: PlanTask[] };
type StudyPlan = { title: string; goal: string; days: PlanDay[]; tips: string[] };

const PLAN_TYPES = [
  { id: 'weekly', title: 'Weekly Study Plan', icon: CalendarCheck, desc: 'Structured plan for the week' },
  { id: 'revision', title: 'Exam Revision Plan', icon: Target, desc: 'Intensive revision schedule' },
  { id: 'daily', title: 'Daily Focus Plan', icon: Clock, desc: 'Today\'s study roadmap' },
];

const EMPTY_PLAN: StudyPlan = { title: '', goal: '', days: [], tips: [] };

export default function StudyPlanner() {
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null);
  const [plan, setPlan] = useState<StudyPlan>(EMPTY_PLAN);
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const { data: plans, loading, error, refresh } = useFetch<StudyPlan[]>('/ai/study-plans');

  useEffect(() => {
    Animated.timing(fadeAnim, { toValue: 1, duration: 600, useNativeDriver: true }).start();
  }, []);

  const toggleTask = (dayIndex: number, taskIndex: number) => {
    const newDays = [...plan.days];
    newDays[dayIndex] = {
      ...newDays[dayIndex],
      tasks: newDays[dayIndex].tasks.map((t, i) => i === taskIndex ? { ...t, done: !t.done } : t),
    };
    setPlan({ ...plan, days: newDays });
  };

  const totalTasks = plan.days.reduce((s, d) => s + d.tasks.length, 0);
  const doneTasks = plan.days.reduce((s, d) => s + d.tasks.filter(t => t.done).length, 0);
  const progress = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

  const selectPlanType = (planType: string) => {
    const matched = plans?.find((p: any) => p.type === planType);
    if (matched) {
      setPlan(matched);
    } else {
      setPlan(EMPTY_PLAN);
    }
    setSelectedPlan(planType);
  };

  if (selectedPlan) {
    return (
      <ErrorBoundary>
        <Animated.View style={{ flex: 1, backgroundColor: theme.colors.surface, opacity: fadeAnim }}>
          <SafeAreaView edges={['top']} style={{ flex: 1 }}>
            <PageHeader
              title={plan.title || 'Study Plan'}
              subtitle={plan.goal ? `Goal: ${plan.goal}` : undefined}
              onBack={() => setSelectedPlan(null)}
              tone="dark"
              gradient={[theme.colors.brand, theme.colors.violet600]}
              style={{ borderBottomLeftRadius: 24, borderBottomRightRadius: 24, overflow: 'hidden' }}
            >
              {totalTasks > 0 && (
                <View style={styles.progressWrap}>
                  <View style={styles.progressRow}>
                    <View style={styles.progressBg}>
                      <View style={[styles.progressFill, { width: `${progress}%` }]} />
                    </View>
                    <Text style={{ color: theme.colors.white, fontWeight: '700', fontSize: 12 }}>{progress}%</Text>
                  </View>
                </View>
              )}
            </PageHeader>

            <ScrollView contentContainerStyle={{ padding: theme.screen.pad(16), gap: 16 }}>
              <AsyncView
                loading={loading && !plans}
                error={error}
                onRetry={refresh}
                loadingNode={
                  <Card style={{ padding: theme.screen.pad(24), alignItems: 'center', gap: 8 }}>
                    <Text style={{ color: theme.colors.muted }}>Loading study plans...</Text>
                  </Card>
                }
                empty={!loading && !error && plan.days.length === 0}
                emptyNode={
                  <Card style={{ padding: theme.screen.pad(24), alignItems: 'center', gap: 12 }}>
                    <BookOpen size={40} color={theme.colors.brand} />
                    <Text style={{ fontWeight: '700', fontSize: 16, color: theme.colors.text }}>No plan generated yet</Text>
                    <Text style={{ fontSize: 13, color: theme.colors.muted, textAlign: 'center' }}>
                      Use AI to create your study plan. Select a plan type and let AI build a personalized schedule for you.
                    </Text>
                  </Card>
                }
              >
                {plan.days.map((day, di) => (
                <Card key={di} style={{ padding: theme.screen.pad(16), gap: 10 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <View>
                      <Text style={{ fontWeight: '800', fontSize: 15, color: theme.colors.text }}>{day.day}</Text>
                      <Text style={{ fontSize: 12, color: theme.colors.muted }}>{day.focus}</Text>
                    </View>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: day.tasks.every(t => t.done) ? theme.colors.success : theme.colors.brand }}>
                      {day.tasks.filter(t => t.done).length}/{day.tasks.length}
                    </Text>
                  </View>

                  {day.tasks.map((task, ti) => (
                    <Pressable key={ti} onPress={() => toggleTask(di, ti)}
                      style={[styles.taskItem, task.done && styles.taskDone]} accessibilityLabel={`task.task`} accessibilityRole="button">
                      <View style={[styles.checkbox, task.done && styles.checkboxDone]}>
                        {task.done && <Check size={10} color={theme.colors.white} />}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.taskText, task.done && styles.taskTextDone]}>{task.task}</Text>
                        <View style={{ flexDirection: 'row', gap: 6, marginTop: 3 }}>
                          <Text style={styles.taskMeta}>{task.time}</Text>
                          <Text style={styles.taskMeta}>{task.course}</Text>
                        </View>
                      </View>
                    </Pressable>
                  ))}
                </Card>
              ))}

              {plan.tips.length > 0 && (
                <Card style={{ padding: theme.screen.pad(16), gap: 8, backgroundColor: theme.colors.brandTertiary }}>
                  <Text style={{ fontWeight: '700', color: theme.colors.brand }}>AI Study Tips</Text>
                  {plan.tips.map((tip, i) => (
                    <View key={i} style={{ flexDirection: 'row', gap: 6 }}>
                      <Sparkles size={12} color={theme.colors.brand} style={{ marginTop: 2 }} />
                      <Text style={{ fontSize: 12, color: theme.colors.text, flex: 1, lineHeight: 16 }}>{tip}</Text>
                    </View>
                  ))}
                </Card>
              )}
              </AsyncView>
            </ScrollView>
          </SafeAreaView>
        </Animated.View>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <Animated.View style={{ flex: 1, backgroundColor: theme.colors.surface, opacity: fadeAnim }}>
        <SafeAreaView edges={['top']} style={{ flex: 1 }}>
          <PageHeader
            title="AI Study Planner"
            subtitle="Organize your study schedule with AI"
            tone="dark"
            gradient={[theme.colors.brand, theme.colors.violet600]}
            badge={<View style={styles.heroIcon}><Sparkles size={22} color={theme.colors.white} /></View>}
            style={{ borderBottomLeftRadius: 24, borderBottomRightRadius: 24, overflow: 'hidden' }}
          />

          <ScrollView contentContainerStyle={{ padding: theme.screen.pad(16), gap: 16 }}>
            {PLAN_TYPES.map((type) => {
              const Icon = type.icon;
              return (
                <Pressable key={type.id} onPress={() => selectPlanType(type.id)} accessibilityLabel={`type.title`} accessibilityRole="button">
                  <Card style={{ padding: theme.screen.pad(16), gap: 10 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                      <View style={styles.typeIcon}>
                        <Icon size={24} color={theme.colors.brand} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontWeight: '700', fontSize: 16, color: theme.colors.text }}>{type.title}</Text>
                        <Text style={{ fontSize: 12, color: theme.colors.muted, marginTop: 2 }}>{type.desc}</Text>
                      </View>
                      <ChevronRight size={16} color={theme.colors.muted} />
                    </View>
                  </Card>
                </Pressable>
              );
            })}

            <SectionTitle>Quick Stats</SectionTitle>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Card style={{ flex: 1, alignItems: 'center', padding: theme.screen.pad(14), gap: 4 }}>
                <CalendarCheck size={20} color={theme.colors.brand} />
                <Text style={{ fontSize: 18, fontWeight: '800', color: theme.colors.text }}>5</Text>
                <Text style={{ fontSize: 10, color: theme.colors.muted, fontWeight: '600' }}>Active Plans</Text>
              </Card>
              <Card style={{ flex: 1, alignItems: 'center', padding: theme.screen.pad(14), gap: 4 }}>
                <CheckCircle size={20} color={theme.colors.success} />
                <Text style={{ fontSize: 18, fontWeight: '800', color: theme.colors.text }}>23</Text>
                <Text style={{ fontSize: 10, color: theme.colors.muted, fontWeight: '600' }}>Tasks Done</Text>
              </Card>
              <Card style={{ flex: 1, alignItems: 'center', padding: theme.screen.pad(14), gap: 4 }}>
                <Target size={20} color={theme.colors.warning} />
                <Text style={{ fontSize: 18, fontWeight: '800', color: theme.colors.text }}>78%</Text>
                <Text style={{ fontSize: 10, color: theme.colors.muted, fontWeight: '600' }}>Completion</Text>
              </Card>
            </View>

            <SectionTitle>Study Streak</SectionTitle>
            <Card style={{ padding: theme.screen.pad(16), gap: 8 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, i) => (
                  <View key={i} style={{ alignItems: 'center', gap: 6 }}>
                    <Text style={{ fontSize: 10, color: theme.colors.muted }}>{d}</Text>
                    <View style={[styles.streakDot, i < 5 && styles.streakActive]}>
                      {i < 5 && <Check size={10} color={theme.colors.white} />}
                    </View>
                  </View>
                ))}
              </View>
              <Text style={{ textAlign: 'center', fontSize: 12, color: theme.colors.muted, marginTop: 4 }}>5-day streak! Keep it up!</Text>
            </Card>
          </ScrollView>
        </SafeAreaView>
      </Animated.View>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  heroIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  progressWrap: { paddingHorizontal: theme.screen.pad(16), paddingBottom: 18 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  progressBg: { flex: 1, height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.2)' },
  progressFill: { height: '100%', borderRadius: 4, backgroundColor: theme.colors.white },
  typeIcon: { width: 48, height: 48, borderRadius: 14, backgroundColor: theme.colors.brandTertiary, alignItems: 'center', justifyContent: 'center' },
  taskItem: { flexDirection: 'row', gap: 10, padding: theme.screen.pad(10), borderRadius: 10, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'flex-start' },
  taskDone: { backgroundColor: theme.colors.successA10, borderColor: theme.colors.successA30 },
  checkbox: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: theme.colors.border, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  checkboxDone: { backgroundColor: theme.colors.success, borderColor: theme.colors.success },
  taskText: { fontSize: 13, color: theme.colors.text, lineHeight: 18 },
  taskTextDone: { textDecorationLine: 'line-through', color: theme.colors.muted },
  taskMeta: { fontSize: 10, color: theme.colors.muted, backgroundColor: theme.colors.surfaceTertiary, borderRadius: 4, paddingHorizontal: theme.screen.pad(6), paddingVertical: 1, overflow: 'hidden' },
  streakDot: { width: 28, height: 28, borderRadius: 14, backgroundColor: theme.colors.surfaceTertiary, alignItems: 'center', justifyContent: 'center' },
  streakActive: { backgroundColor: theme.colors.success },
});

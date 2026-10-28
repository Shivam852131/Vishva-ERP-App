import React, { useState, useRef, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, Animated, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '@/src/theme';
import { AsyncView, Card, SectionTitle, GradientButton, PageHeader } from '@/src/ui';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import { useFetch } from '@/src/hooks/useFetch';
import { api } from '@/src/api';
import {
  Sparkles, Compass, Briefcase, GraduationCap, TrendingUp,
  Code, FlaskConical, Palette, BookOpen, ChevronRight, Star,
  ArrowRight, Check, Globe, AlertTriangle,
} from 'lucide-react-native';

export default function CareerAdvisor() {
  const [step, setStep] = useState<'assess' | 'results'>('assess');
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [selectedCareer, setSelectedCareer] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [recommendations, setRecommendations] = useState<any[]>([]);
  const [skillRecs, setSkillRecs] = useState<any[]>([]);
  const [overallReadiness, setOverallReadiness] = useState(0);
  const fadeAnim = useRef(new Animated.Value(0)).current;

  const { data: profile, loading: loadingProfile, error: errorProfile, refresh: refreshProfile } = useFetch<any>('/skills/profile');
  const { data: careerMatches = [], loading: loadingMatches, error: errorMatches, refresh: refreshMatches } = useFetch<any[]>('/skills/career-matches');

  useEffect(() => {
    Animated.timing(fadeAnim, { toValue: 1, duration: 600, useNativeDriver: true }).start();
  }, []);

  const QUESTIONS = [
    { key: 'interest', q: 'What type of work interests you most?', options: ['Building things (code, systems)', 'Solving problems (analysis, research)', 'Creating designs (visual, UX)', 'Leading teams (management)'] },
    { key: 'style', q: 'Your preferred work style?', options: ['Independent deep work', 'Collaborative team projects', 'Mixed - depends on the task', 'Fast-paced, deadline-driven'] },
    { key: 'values', q: 'What matters most in your career?', options: ['High salary', 'Work-life balance', 'Impact on society', 'Learning & growth'] },
  ];

  const handleAnswer = (qKey: string, val: number) => {
    setAnswers(prev => ({ ...prev, [qKey]: val }));
  };

  const handleAnalyze = async () => {
    if (Object.keys(answers).length < QUESTIONS.length) return;
    setAnalyzing(true);
    try {
      const data = await api('/skills/career-recommendations');
      const matches = data.allMatches || data.topMatches || data.recommendations || [];
      setRecommendations(Array.isArray(matches) ? matches : []);
      setSkillRecs(data.skillRecommendations || []);
      setOverallReadiness(data.overallReadiness || 0);
    } catch {}
    setStep('results');
    setAnalyzing(false);
  };

  const skills = profile?.skills || [];
  const skillSnapshot = skills.length > 0 ? skills.slice(0, 6).map((s: any) => ({
    name: s.name,
    level: s.score || 0,
  })) : [
    { name: 'No skills added yet', level: 0 },
  ];

  const careerResults = recommendations.length > 0 ? recommendations : careerMatches;

  return (
    <ErrorBoundary>
      <Animated.View style={{ flex: 1, backgroundColor: theme.colors.surface, opacity: fadeAnim }}>
        <SafeAreaView edges={['top']} style={{ flex: 1 }}>
          <PageHeader
            title="AI Career Advisor"
            subtitle="Discover your ideal career path"
            tone="dark"
            gradient={[theme.colors.brand, theme.colors.violet600]}
            badge={<View style={styles.heroIcon}><Sparkles size={22} color={theme.colors.white} /></View>}
            style={{ borderBottomLeftRadius: 24, borderBottomRightRadius: 24, overflow: 'hidden' }}
          />

          <ScrollView contentContainerStyle={{ padding: theme.screen.pad(16), gap: 16 }}>
            {step === 'assess' ? (
              <>
                <SectionTitle>Skills Snapshot</SectionTitle>
                <AsyncView
                  loading={loadingProfile && !profile}
                  error={errorProfile}
                  onRetry={refreshProfile}
                >
                {skillSnapshot.map((s: any, i: number) => (
                  <Card key={i} style={{ padding: theme.screen.pad(12), gap: 6 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ fontSize: 13, fontWeight: '600', color: theme.colors.text }}>{s.name}</Text>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: theme.colors.brand }}>{s.level}%</Text>
                    </View>
                    <View style={styles.progressBar}>
                      <View style={[styles.progressFill, { width: `${s.level}%`, backgroundColor: s.level >= 80 ? theme.colors.success : s.level >= 60 ? theme.colors.brand : theme.colors.warning }]} />
                    </View>
                  </Card>
                ))}
                </AsyncView>

                <SectionTitle>Quick Assessment</SectionTitle>
                {QUESTIONS.map((q) => (
                  <Card key={q.key} style={{ padding: theme.screen.pad(16), gap: 10 }}>
                    <Text style={{ fontWeight: '700', color: theme.colors.text }}>{q.q}</Text>
                    {q.options.map((opt, oi) => (
                      <Pressable key={oi} onPress={() => handleAnswer(q.key, oi)}
                        style={[styles.optionBtn, answers[q.key] === oi && styles.optionActive]} accessibilityLabel={`opt`} accessibilityRole="button">
                        {answers[q.key] === oi && <Check size={14} color={theme.colors.white} />}
                        <Text style={[styles.optionText, answers[q.key] === oi && { color: theme.colors.white }]}>{opt}</Text>
                      </Pressable>
                    ))}
                  </Card>
                ))}

                <GradientButton label={analyzing ? 'Analyzing...' : 'Get Career Recommendations'} onPress={handleAnalyze} loading={analyzing} />
              </>
            ) : (
              <>
                <Card style={{ padding: theme.screen.pad(16), alignItems: 'center', gap: 8 }}>
                  <Compass size={32} color={theme.colors.brand} />
                  <Text style={{ fontWeight: '800', fontSize: 16, color: theme.colors.text }}>Top Career Matches</Text>
                  <Text style={{ fontSize: 12, color: theme.colors.muted }}>Based on your skills, interests & preferences</Text>
                  {overallReadiness > 0 && (
                    <View style={{ backgroundColor: theme.colors.brandTertiary, borderRadius: 12, paddingHorizontal: theme.screen.pad(12), paddingVertical: 6, marginTop: 4 }}>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: theme.colors.brand }}>Overall Readiness: {overallReadiness}%</Text>
                    </View>
                  )}
                </Card>

                <AsyncView
                  loading={
                    loadingMatches &&
                    careerMatches.length === 0 &&
                    recommendations.length === 0
                  }
                  error={recommendations.length === 0 ? errorMatches : null}
                  onRetry={refreshMatches}
                  empty={
                    !loadingMatches &&
                    !errorMatches &&
                    careerResults.length === 0
                  }
                  emptyTitle="No recommendations yet"
                  emptySub="Complete your skill profile to get personalized career recommendations"
                >
                  {careerResults.map((career: any, i: number) => {
                    const matchPct = career.matchScore || career.match || career.match_percentage || Math.max(90 - i * 8, 50);
                    const title = career.title || career.name || career.career || `Career ${i + 1}`;
                    const salary = career.salaryRange || career.salary || career.salary_range || '';
                    const growth = career.growth || career.growth_rate || '';
                    const requiredSkills = career.gaps?.filter((g: any) => g.gap > 0).map((g: any) => g.skillName) || career.skills || career.required_skills || [];
                    const education = career.education || '';
                    const readiness = career.readiness || '';

                    return (
                      <Pressable key={career.id || career.key || i} onPress={() => setSelectedCareer(selectedCareer === title ? null : title)} accessibilityLabel={`title`} accessibilityRole="button">
                        <Card style={{ padding: theme.screen.pad(16), gap: 10 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                            <View style={styles.careerIcon}>
                              <Briefcase size={22} color={theme.colors.brand} />
                            </View>
                            <View style={{ flex: 1 }}>
                              <Text style={{ fontWeight: '700', color: theme.colors.text }}>{title}</Text>
                              {education ? <Text style={{ fontSize: 12, color: theme.colors.muted }}>{education}</Text> : null}
                            </View>
                            <View style={styles.matchBadge}>
                              <Text style={{ color: theme.colors.white, fontWeight: '800', fontSize: 14 }}>{matchPct}%</Text>
                            </View>
                          </View>

                          {selectedCareer === title && (
                            <View style={{ gap: 10, marginTop: 8 }}>
                              {career.desc && <Text style={{ fontSize: 13, color: theme.colors.muted, lineHeight: 18 }}>{career.desc}</Text>}
                              <View style={{ flexDirection: 'row', gap: 12 }}>
                                {salary && (
                                  <View style={styles.metaItem}>
                                    <Briefcase size={12} color={theme.colors.brand} />
                                    <Text style={styles.metaText}>{salary}</Text>
                                  </View>
                                )}
                                {growth && (
                                  <View style={styles.metaItem}>
                                    <TrendingUp size={12} color={theme.colors.success} />
                                    <Text style={styles.metaText}>{growth} growth</Text>
                                  </View>
                                )}
                              </View>
                              {requiredSkills.length > 0 && (
                                <View>
                                  <Text style={{ fontSize: 11, fontWeight: '700', color: theme.colors.muted, marginBottom: 4 }}>Key Skills Needed:</Text>
                                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                                    {requiredSkills.map((sk: string, si: number) => (
                                      <View key={si} style={styles.skillChip}>
                                        <Text style={{ fontSize: 11, color: theme.colors.brand, fontWeight: '600' }}>{sk}</Text>
                                      </View>
                                    ))}
                                  </View>
                                </View>
                              )}
                            </View>
                          )}
                          <ChevronRight size={14} color={theme.colors.muted} style={{ alignSelf: 'flex-end' }} />
                        </Card>
                      </Pressable>
                    );
                  })}
                </AsyncView>

                {skillRecs.length > 0 && (
                  <>
                    <SectionTitle>Skill Gaps to Address</SectionTitle>
                    {skillRecs.map((sr: any, i: number) => (
                      <Card key={i} style={{ padding: theme.screen.pad(12), gap: 6 }}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                          <Text style={{ fontSize: 13, fontWeight: '700', color: theme.colors.text }}>{sr.skill}</Text>
                          <View style={{ backgroundColor: sr.priority === 'high' ? theme.colors.red100 : sr.priority === 'medium' ? theme.colors.amber100 : theme.colors.green100, borderRadius: 8, paddingHorizontal: theme.screen.pad(8), paddingVertical: 3 }}>
                            <Text style={{ fontSize: 10, fontWeight: '700', color: sr.priority === 'high' ? theme.colors.error : sr.priority === 'medium' ? theme.colors.warning : theme.colors.success }}>
                              {sr.priority?.toUpperCase()}
                            </Text>
                          </View>
                        </View>
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          <Text style={{ fontSize: 11, color: theme.colors.muted }}>Current: {sr.currentScore}%</Text>
                          <Text style={{ fontSize: 11, color: theme.colors.muted }}>Target: {sr.targetScore}%</Text>
                          <Text style={{ fontSize: 11, color: theme.colors.error, fontWeight: '600' }}>Gap: {sr.gap}%</Text>
                        </View>
                      </Card>
                    ))}
                  </>
                )}

                <GradientButton label="Retake Assessment" onPress={() => { setStep('assess'); setAnswers({}); setSelectedCareer(null); setRecommendations([]); setSkillRecs([]); setOverallReadiness(0); }} />
              </>
            )}
          </ScrollView>
        </SafeAreaView>
      </Animated.View>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  heroIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  progressBar: { height: 6, borderRadius: 3, backgroundColor: theme.colors.surfaceTertiary, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 3 },
  optionBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: theme.screen.pad(14), borderRadius: 12, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border },
  optionActive: { backgroundColor: theme.colors.brand, borderColor: theme.colors.brand },
  optionText: { fontSize: 13, color: theme.colors.text, fontWeight: '500', flex: 1 },
  careerIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: theme.colors.brandTertiary, alignItems: 'center', justifyContent: 'center' },
  matchBadge: { backgroundColor: theme.colors.brand, borderRadius: 12, paddingHorizontal: theme.screen.pad(10), paddingVertical: 5 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontSize: 11, fontWeight: '600', color: theme.colors.muted },
  skillChip: { backgroundColor: theme.colors.brandTertiary, borderRadius: 8, paddingHorizontal: theme.screen.pad(8), paddingVertical: 4, borderWidth: 1, borderColor: theme.colors.brand + '20' },
});

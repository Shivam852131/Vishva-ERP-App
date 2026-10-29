import React, { useMemo, useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, RefreshControl, Modal, Alert, FlatList } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Award, BadgeCheck, Plus, X, Trash2, Sparkles,
  FolderGit2, ThumbsUp, TrendingUp, ExternalLink, ChevronRight,
  BarChart3, Target, Shield, Zap, Filter, Search,
} from 'lucide-react-native';
import { useFetch } from '@/src/hooks/useFetch';
import { subscribeRealtime } from '@/src/realtime/socket';
import { api } from '@/src/api';
import type { SkillProfile, SkillCatalogItem, SkillEntry } from '@/src/types';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import { theme } from '@/src/theme';
import { Card, AsyncView, ChipBtn, Button, Input, ProgressBar, EmptyState, StatCard, PageHeader } from '@/src/ui';
import { confirmDestructive } from '@/src/utils/confirm';
import { LEVEL_COLORS, LEVEL_BG, CATEGORY_LABELS, CATEGORY_ICONS, RATING_STEPS } from '@/src/screens/skill-profile/constants';
import sharedStyles from '@/src/screens/skill-profile/sharedStyles';
import StatGrid from '@/src/screens/skill-profile/StatGrid';
import SkillRow from '@/src/screens/skill-profile/SkillRow';
import AddSkillModal from '@/src/screens/skill-profile/AddSkillModal';
import ProjectModal from '@/src/screens/skill-profile/ProjectModal';
import CertificationModal from '@/src/screens/skill-profile/CertificationModal';

const TABS = [
  { key: 'skills', label: 'Skills', icon: BarChart3 },
  { key: 'projects', label: 'Projects', icon: FolderGit2 },
  { key: 'credentials', label: 'Credentials', icon: Shield },
];

// ─── Screen ──────────────────────────────────────────────────────
export default function SkillProfileScreen() {
  const [tab, setTab] = useState('skills');
  const [showSkill, setShowSkill] = useState(false);
  const [showProject, setShowProject] = useState(false);
  const [showCert, setShowCert] = useState(false);

  const { data, loading, error, refresh } = useFetch<SkillProfile>('/skills/profile');

  useEffect(() => {
    const unsubs = [
      subscribeRealtime('skills:updated', () => refresh()),
      subscribeRealtime('skills:removed', () => refresh()),
      subscribeRealtime('skills:endorsed', () => refresh()),
      subscribeRealtime('skills:certifications-changed', () => refresh()),
      subscribeRealtime('skills:projects-changed', () => refresh()),
      subscribeRealtime('assessment:submitted', () => refresh()),
    ];
    return () => unsubs.forEach(u => u());
  }, [refresh]);

  const grouped = useMemo(() => {
    const map = new Map<string, SkillEntry[]>();
    for (const skill of data?.skills || []) {
      const list = map.get(skill.category) || [];
      list.push(skill);
      map.set(skill.category, list);
    }
    return Array.from(map.entries());
  }, [data?.skills]);

  const removeSkill = (skill: SkillEntry) => {
    confirmDestructive({
      title: 'Remove skill?',
      message: `${skill.name} will be removed from your profile.`,
      confirmLabel: 'Remove',
      onConfirm: async () => {
        try {
          await api(`/skills/profile/${skill.skill_key}`, { method: 'DELETE' });
          refresh();
        } catch (e: any) {
          Alert.alert('Could not remove', e?.message || 'Please try again.');
        }
      },
    });
  };

  const removeItem = (kind: 'projects' | 'certifications', id: string, label: string) => {
    confirmDestructive({
      title: `Remove ${label}?`,
      message: 'This cannot be undone.',
      confirmLabel: 'Remove',
      onConfirm: async () => {
        try {
          await api(`/skills/${kind}/${id}`, { method: 'DELETE' });
          refresh();
        } catch (e: any) {
          Alert.alert('Could not remove', e?.message || 'Please try again.');
        }
      },
    });
  };

  const summary = data?.summary;
  const skillCount = data?.skills?.length || 0;
  const verifiedPct = skillCount > 0 ? Math.round(((summary?.verified_skills || 0) / skillCount) * 100) : 0;

  return (
    <ErrorBoundary>
      <SafeAreaView edges={['top']} style={styles.container}>
        {/* ── Header ── */}
        <PageHeader
          title="Skill Profile"
          subtitle="Competency Management"
          testID="back-btn"
          rightAction={
            <View style={styles.badgeCount}>
              <Text style={styles.badgeText}>{skillCount}</Text>
            </View>
          }
        />

        {/* ── Stats Section ── */}
        <ScrollView
          style={styles.scrollContainer}
          contentContainerStyle={styles.scrollContent}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={theme.colors.brandPrimary} />}
          showsVerticalScrollIndicator={false}
        >
          <AsyncView loading={loading && !data} error={error} onRetry={refresh} empty={false}>
            {/* Summary Stats */}
            <StatGrid summary={summary} />

            {/* Readiness Bar */}
            <View style={styles.readinessCard}>
              <View style={styles.readinessHeader}>
                <View style={styles.readinessTitleRow}>
                  <Zap size={14} color={theme.colors.brandPrimary} />
                  <Text style={styles.readinessTitle}>Skill Readiness</Text>
                </View>
                <Text style={styles.readinessPct}>{verifiedPct}%</Text>
              </View>
              <ProgressBar value={verifiedPct} max={100} height={6} color={theme.colors.brandPrimary} />
              <Text style={styles.readinessMeta}>
                {summary?.verified_skills || 0} of {skillCount} skills verified via assessment
              </Text>
            </View>

            {/* ── Tabs ── */}
            <View style={styles.tabBar}>
              {TABS.map(t => (
                <Pressable
                  key={t.key}
                  onPress={() => setTab(t.key)}
                  style={[styles.tab, tab === t.key && styles.tabActive]}
                 accessibilityLabel={`t.label`} accessibilityRole="button">
                  <t.icon size={14} color={tab === t.key ? theme.colors.brandPrimary : theme.colors.muted} />
                  <Text style={[styles.tabLabel, tab === t.key && styles.tabLabelActive]}>
                    {t.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            {/* ── Skills Tab ── */}
            {tab === 'skills' && (
              <View style={styles.tabContent}>
                <View style={styles.toolbar}>
                  <Text style={styles.toolbarTitle}>Skill Registry</Text>
                  <Pressable onPress={() => setShowSkill(true)} style={styles.addBtn} accessibilityLabel="Add Skill" accessibilityRole="button">
                    <Plus size={14} color={theme.colors.white} />
                    <Text style={styles.addBtnText}>Add Skill</Text>
                  </Pressable>
                </View>

                {skillCount === 0 ? (
                  <EmptyState
                    title="No skills registered"
                    sub="Start building your competency profile by adding skills from the catalog."
                    icon={<Sparkles size={40} color={theme.colors.muted} />}
                  />
                ) : (
                  grouped.map(([category, skills]) => (
                    <View key={category} style={styles.categoryGroup}>
                      <View style={styles.categoryHeader}>
                        <Text style={styles.categoryIcon}>{CATEGORY_ICONS[category] || '📋'}</Text>
                        <Text style={styles.categoryTitle}>{CATEGORY_LABELS[category] || category}</Text>
                        <View style={styles.categoryCount}>
                          <Text style={styles.categoryCountText}>{skills.length}</Text>
                        </View>
                      </View>
                      <View style={styles.tableHeader}>
                        <Text style={[styles.tableHeaderText, { flex: 1 }]}>SKILL</Text>
                        <Text style={[styles.tableHeaderText, { width: 52, textAlign: 'center' }]}>SCORE</Text>
                        <Text style={[styles.tableHeaderText, { width: 72, textAlign: 'center' }]}>LEVEL</Text>
                        <Text style={[styles.tableHeaderText, { width: 32 }]}></Text>
                      </View>
                      {skills.map(skill => (
                        <SkillRow key={skill.skill_key} skill={skill} onRemove={() => removeSkill(skill)} />
                      ))}
                    </View>
                  ))
                )}

                {/* Endorsements */}
                {(data?.endorsements || []).length > 0 && (
                  <View style={styles.categoryGroup}>
                    <View style={styles.categoryHeader}>
                      <Text style={styles.categoryIcon}>👍</Text>
                      <Text style={styles.categoryTitle}>Endorsements</Text>
                      <View style={styles.categoryCount}>
                        <Text style={styles.categoryCountText}>{(data?.endorsements || []).length}</Text>
                      </View>
                    </View>
                    {(data?.endorsements || []).map(endorsement => (
                      <View key={endorsement.id} style={styles.endorsementRow}>
                        <View style={styles.endorsementAvatar}>
                          <Text style={{ fontSize: 12, fontWeight: '700', color: theme.colors.brandPrimary }}>
                            {endorsement.endorser_name?.charAt(0) || '?'}
                          </Text>
                        </View>
                        <View style={styles.endorsementInfo}>
                          <Text style={styles.endorsementName}>{endorsement.endorser_name}</Text>
                          <Text style={styles.endorsementMeta}>
                            endorsed {endorsement.skill_key} · {endorsement.endorser_role}
                          </Text>
                          {endorsement.note ? <Text style={styles.endorsementNote}>{endorsement.note}</Text> : null}
                        </View>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            )}

            {/* ── Projects Tab ── */}
            {tab === 'projects' && (
              <View style={styles.tabContent}>
                <View style={styles.toolbar}>
                  <Text style={styles.toolbarTitle}>Project Portfolio</Text>
                  <Pressable onPress={() => setShowProject(true)} style={styles.addBtn} accessibilityLabel="Add Project" accessibilityRole="button">
                    <Plus size={14} color={theme.colors.white} />
                    <Text style={styles.addBtnText}>Add Project</Text>
                  </Pressable>
                </View>

                {(data?.projects || []).length === 0 ? (
                  <EmptyState
                    title="No projects yet"
                    sub="Document your project work to showcase practical experience."
                    icon={<FolderGit2 size={40} color={theme.colors.muted} />}
                  />
                ) : (
                  (data?.projects || []).map(project => (
                    <View key={project.id} style={styles.projectCard}>
                      <View style={styles.projectHeader}>
                        <View style={styles.projectIconWrap}>
                          <FolderGit2 size={16} color={theme.colors.brandPrimary} />
                        </View>
                        <View style={styles.projectInfo}>
                          <Text style={styles.projectTitle}>{project.title}</Text>
                          {project.description ? (
                            <Text style={styles.projectDesc} numberOfLines={2}>{project.description}</Text>
                          ) : null}
                        </View>
                        <Pressable onPress={() => removeItem('projects', project.id, 'project')} style={sharedStyles.removeBtn} accessibilityLabel="Remove project" accessibilityRole="button" hitSlop={8}>
                          <Trash2 size={13} color={theme.colors.muted} />
                        </Pressable>
                      </View>
                      {project.repo_url ? (
                        <View style={styles.projectLink}>
                          <ExternalLink size={11} color={theme.colors.brandPrimary} />
                          <Text style={styles.projectLinkText} numberOfLines={1}>{project.repo_url}</Text>
                        </View>
                      ) : null}
                    </View>
                  ))
                )}
              </View>
            )}

            {/* ── Credentials Tab ── */}
            {tab === 'credentials' && (
              <View style={styles.tabContent}>
                <View style={styles.toolbar}>
                  <Text style={styles.toolbarTitle}>Credentials & Certifications</Text>
                  <Pressable onPress={() => setShowCert(true)} style={styles.addBtn} accessibilityLabel="Add Cert" accessibilityRole="button">
                    <Plus size={14} color={theme.colors.white} />
                    <Text style={styles.addBtnText}>Add Cert</Text>
                  </Pressable>
                </View>

                {(data?.certifications || []).length === 0 ? (
                  <EmptyState
                    title="No certifications yet"
                    sub="Pass a skill assessment to automatically earn verified credentials."
                    icon={<Award size={40} color={theme.colors.muted} />}
                  />
                ) : (
                  (data?.certifications || []).map(certification => (
                    <View key={certification.id} style={styles.certCard}>
                      <View style={styles.certLeft}>
                        <View style={[styles.certIconWrap, certification.source === 'assessment' && styles.certIconVerified]}>
                          <Award size={16} color={certification.source === 'assessment' ? theme.colors.white : theme.colors.brandPrimary} />
                        </View>
                        <View style={styles.certInfo}>
                          <Text style={styles.certTitle}>{certification.title}</Text>
                          <Text style={styles.certIssuer}>{certification.issuer}</Text>
                          <Text style={styles.certDate}>
                            {new Date(certification.issued_at).toLocaleDateString()}
                            {certification.credential_id ? ` · ${certification.credential_id}` : ''}
                          </Text>
                        </View>
                      </View>
                      {certification.source === 'assessment' ? (
                        <View style={styles.verifiedBadge}>
                          <Text style={styles.verifiedBadgeText}>VERIFIED</Text>
                        </View>
                      ) : (
                        <Pressable onPress={() => removeItem('certifications', certification.id, 'certification')} style={sharedStyles.removeBtn} accessibilityLabel="Remove certification" accessibilityRole="button" hitSlop={8}>
                          <Trash2 size={13} color={theme.colors.muted} />
                        </Pressable>
                      )}
                    </View>
                  ))
                )}
              </View>
            )}
          </AsyncView>
        </ScrollView>

        <AddSkillModal
          visible={showSkill}
          existing={data?.skills || []}
          onClose={() => setShowSkill(false)}
          onSaved={refresh}
        />
        <ProjectModal visible={showProject} onClose={() => setShowProject(false)} onSaved={refresh} />
        <CertificationModal visible={showCert} onClose={() => setShowCert(false)} onSaved={refresh} />
      </SafeAreaView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg },
  badgeCount: {
    backgroundColor: theme.colors.brandPrimary,
    paddingHorizontal: theme.screen.pad(10),
    paddingVertical: 4,
    borderRadius: theme.radius.pill,
  },
  badgeText: { color: theme.colors.white, fontSize: 12, fontWeight: '700' },
  scrollContainer: { flex: 1 },
  scrollContent: { padding: theme.screen.pad(theme.spacing.lg), paddingBottom: 100, gap: theme.spacing.md },
  readinessCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    padding: theme.screen.pad(theme.spacing.md),
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: theme.spacing.sm,
    ...theme.shadow.xs,
  },
  readinessHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  readinessTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  readinessTitle: { fontSize: 12, fontWeight: '700', color: theme.colors.onSurface },
  readinessPct: { fontSize: 14, fontWeight: '800', color: theme.colors.brandPrimary },
  readinessMeta: { fontSize: 11, color: theme.colors.muted },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    padding: theme.screen.pad(3),
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 4,
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: theme.radius.sm,
    gap: 5,
  },
  tabActive: { backgroundColor: theme.colors.brandTertiary },
  tabLabel: { fontSize: 12, fontWeight: '600', color: theme.colors.muted },
  tabLabelActive: { color: theme.colors.brandPrimary, fontWeight: '700' },
  tabContent: { gap: theme.spacing.md },
  toolbar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  toolbarTitle: { fontSize: 13, fontWeight: '700', color: theme.colors.onSurface, textTransform: 'uppercase', letterSpacing: 0.3 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: theme.colors.brandPrimary,
    paddingHorizontal: theme.screen.pad(12),
    paddingVertical: 7,
    borderRadius: theme.radius.sm,
    ...theme.shadow.xs,
  },
  addBtnText: { color: theme.colors.white, fontSize: 11, fontWeight: '700' },
  categoryGroup: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: 'hidden',
    ...theme.shadow.xs,
  },
  categoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: theme.screen.pad(theme.spacing.md),
    paddingVertical: theme.spacing.sm,
    backgroundColor: theme.colors.surfaceTertiary,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    gap: 8,
  },
  categoryIcon: { fontSize: 14 },
  categoryTitle: { flex: 1, fontSize: 12, fontWeight: '700', color: theme.colors.onSurface, textTransform: 'uppercase', letterSpacing: 0.3 },
  categoryCount: {
    backgroundColor: theme.colors.brandPrimary + '15',
    paddingHorizontal: theme.screen.pad(8),
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  categoryCountText: { fontSize: 10, fontWeight: '700', color: theme.colors.brandPrimary },
  tableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: theme.screen.pad(theme.spacing.md),
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  tableHeaderText: { fontSize: 9, fontWeight: '700', color: theme.colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  endorsementRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: theme.screen.pad(theme.spacing.md),
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    gap: 10,
  },
  endorsementAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: theme.colors.brandTertiary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  endorsementInfo: { flex: 1 },
  endorsementName: { fontSize: 12, fontWeight: '700', color: theme.colors.onSurface },
  endorsementMeta: { fontSize: 10, color: theme.colors.muted, marginTop: 1 },
  endorsementNote: { fontSize: 11, color: theme.colors.onSurface, marginTop: 4, lineHeight: 16 },
  projectCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    padding: theme.screen.pad(theme.spacing.md),
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 8,
    ...theme.shadow.xs,
  },
  projectHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  projectIconWrap: {
    width: 32,
    height: 32,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.brandTertiary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  projectInfo: { flex: 1 },
  projectTitle: { fontSize: 13, fontWeight: '700', color: theme.colors.onSurface },
  projectDesc: { fontSize: 11, color: theme.colors.muted, marginTop: 3, lineHeight: 16 },
  projectLink: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingLeft: theme.screen.pad(42) },
  projectLinkText: { fontSize: 10, color: theme.colors.brandPrimary, fontWeight: '600', flex: 1 },
  certCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    padding: theme.screen.pad(theme.spacing.md),
    borderWidth: 1,
    borderColor: theme.colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    ...theme.shadow.xs,
  },
  certLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  certIconWrap: {
    width: 34,
    height: 34,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.brandTertiary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  certIconVerified: { backgroundColor: theme.colors.success },
  certInfo: { flex: 1 },
  certTitle: { fontSize: 13, fontWeight: '700', color: theme.colors.onSurface },
  certIssuer: { fontSize: 11, color: theme.colors.muted, marginTop: 1 },
  certDate: { fontSize: 10, color: theme.colors.muted, marginTop: 2 },
  verifiedBadge: {
    backgroundColor: theme.colors.green100,
    paddingHorizontal: theme.screen.pad(8),
    paddingVertical: 3,
    borderRadius: theme.radius.xs,
  },
  verifiedBadgeText: { fontSize: 8, fontWeight: '800', color: theme.colors.green600, letterSpacing: 0.5 }
});

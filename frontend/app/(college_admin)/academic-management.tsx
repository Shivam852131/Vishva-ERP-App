import React, { useState, useMemo, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator,
  TextInput, Modal, RefreshControl, KeyboardAvoidingView, Platform, Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Plus, X, Calendar, GraduationCap, Pencil, CheckCircle, ChevronRight, Users,
} from 'lucide-react-native';

import { ErrorBoundary } from '@/src/ErrorBoundary';
import { useFetch, useMutate } from '@/src/hooks/useFetch';
import { theme } from '@/src/theme';
import {
  PageHeader, TabSelector, AsyncView, EmptyState, BadgePill, SearchBar, ChipBtn, Card,
} from '@/src/ui';
import { SUBJECT_TYPES } from '@/src/screens/academic-management/constants';
import { range } from '@/src/screens/academic-management/helpers';
import sharedStyles from '@/src/screens/academic-management/sharedStyles';
import SessionsSection from '@/src/screens/academic-management/SessionsSection';
import ProgramsSection from '@/src/screens/academic-management/ProgramsSection';
import SubjectsSection from '@/src/screens/academic-management/SubjectsSection';
import SectionHeader from '@/src/screens/academic-management/SectionHeader';
import SessionModal from '@/src/screens/academic-management/SessionModal';
import ProgramModal from '@/src/screens/academic-management/ProgramModal';
import BranchModal from '@/src/screens/academic-management/BranchModal';
import SectionModal from '@/src/screens/academic-management/SectionModal';
import SubjectModal from '@/src/screens/academic-management/SubjectModal';

/**
 * College → Academic session → Programme (B.Tech/BCA/…) → Branch (CSE/…)
 * → Year → Semester → Subject. Everything is configurable: no course, branch
 * or subject list is hardcoded anywhere in this screen.
 */

interface SessionRow {
  id: string;
  name: string;
  start_date?: string | null;
  end_date?: string | null;
  active: boolean;
  is_current: boolean;
}

interface ProgramRow {
  id: string;
  code: string;
  name: string;
  level: string;
  duration_years: number;
  semesters_per_year: number;
  total_semesters: number;
  active: boolean;
}

interface BranchRow {
  id: string;
  program_id: string;
  name: string;
  code: string;
  active: boolean;
}

interface SectionRow {
  id: string;
  program_id: string;
  branch_id: string | null;
  year: number;
  name: string;
  active: boolean;
}

interface SubjectRow {
  id: string;
  code: string;
  name: string;
  program_id: string | null;
  branch_id: string | null;
  year: number | null;
  semester: number | null;
  subject_type: string;
  credits: number | null;
  session_ids: string[];
  active: boolean;
}
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export default function AcademicManagementScreen() {
  const [tab, setTab] = useState<'sessions' | 'programs' | 'subjects'>('sessions');
  const [refreshing, setRefreshing] = useState(false);

  const {
    data: sessionsRaw, loading: loadSessions, error: errSessions, refresh: refreshSessions,
  } = useFetch<SessionRow[]>('/academic/sessions');
  const {
    data: programsRaw, loading: loadPrograms, error: errPrograms, refresh: refreshPrograms,
  } = useFetch<ProgramRow[]>('/academic/programs');
  const { data: branchesRaw, loading: loadBranches, error: errBranches, refresh: refreshBranches } =
    useFetch<BranchRow[]>('/academic/branches');
  const { data: sectionsRaw, loading: loadSections, error: errSections, refresh: refreshSections } =
    useFetch<SectionRow[]>('/academic/sections');

  // Dependent subject filters (session → programme → branch → year → semester)
  const [fSession, setFSession] = useState('');
  const [fProgram, setFProgram] = useState('');
  const [fBranch, setFBranch] = useState('');
  const [fYear, setFYear] = useState('');
  const [fSem, setFSem] = useState('');
  const [q, setQ] = useState('');

  const subjectPath = useMemo(() => {
    const parts: string[] = [];
    if (fSession) parts.push(`session_id=${fSession}`);
    if (fProgram) parts.push(`program_id=${fProgram}`);
    if (fBranch) parts.push(`branch_id=${fBranch}`);
    if (fYear) parts.push(`year=${fYear}`);
    if (fSem) parts.push(`semester=${fSem}`);
    if (q.trim()) parts.push(`q=${encodeURIComponent(q.trim())}`);
    return `/academic/subjects${parts.length ? `?${parts.join('&')}` : ''}`;
  }, [fSession, fProgram, fBranch, fYear, fSem, q]);

  const {
    data: subjectsRaw, loading: loadSubjects, error: errSubjects, refresh: refreshSubjects,
  } = useFetch<SubjectRow[]>(subjectPath);

  const sessions = useMemo(() => sessionsRaw || [], [sessionsRaw]);
  const programs = useMemo(() => programsRaw || [], [programsRaw]);
  const branches = useMemo(() => branchesRaw || [], [branchesRaw]);
  const sections = useMemo(() => sectionsRaw || [], [sectionsRaw]);
  const subjects = useMemo(() => subjectsRaw || [], [subjectsRaw]);

  const loading = loadSessions || loadPrograms || loadBranches || loadSections || loadSubjects;
  const error = errSessions || errPrograms || errBranches || errSections || errSubjects;

  const reload = useCallback(() => {
    refreshSessions();
    refreshPrograms();
    refreshBranches();
    refreshSections();
    refreshSubjects();
  }, [refreshSessions, refreshPrograms, refreshBranches, refreshSections, refreshSubjects]);

  React.useEffect(() => {
    if (refreshing && !loading) setRefreshing(false);
  }, [refreshing, loading]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    reload();
  }, [reload]);

  const { mutate, loading: busy } = useMutate();

  /* ── selection state ─────────────────────────────────────────────── */
  const [selProgram, setSelProgram] = useState('');
  const [secYear, setSecYear] = useState('');
  const activeProgram: ProgramRow | null =
    programs.find(p => p.id === selProgram) || programs[0] || null;

  /* ── session modal ───────────────────────────────────────────────── */
  const [sModal, setSModal] = useState(false);
  const [sEdit, setSEdit] = useState<SessionRow | null>(null);
  const [sf, setSf] = useState({ name: '', start: '', end: '', is_current: false });
  const [sErr, setSErr] = useState('');

  const openSession = (row: SessionRow | null) => {
    setSEdit(row);
    setSf(row
      ? { name: row.name, start: row.start_date || '', end: row.end_date || '', is_current: row.is_current }
      : { name: '', start: '', end: '', is_current: sessions.length === 0 });
    setSErr('');
    setSModal(true);
  };

  const saveSession = async () => {
    if (!sf.name.trim()) { setSErr('Session name is required (e.g. 2025-2026)'); return; }
    if (sf.start && !DATE_RE.test(sf.start)) { setSErr('Start date must be YYYY-MM-DD'); return; }
    if (sf.end && !DATE_RE.test(sf.end)) { setSErr('End date must be YYYY-MM-DD'); return; }
    if (sf.start && sf.end && sf.start > sf.end) { setSErr('End date must be on or after start date'); return; }
    setSErr('');
    try {
      const payload = {
        name: sf.name.trim(),
        start_date: sf.start || null,
        end_date: sf.end || null,
        is_current: sf.is_current,
      };
      if (sEdit) await mutate(`/academic/sessions/${sEdit.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      else await mutate('/academic/sessions', { method: 'POST', body: JSON.stringify(payload) });
      setSModal(false);
      refreshSessions();
    } catch (e: any) { setSErr(e.message || 'Could not save the session'); }
  };

  const makeCurrent = async (row: SessionRow) => {
    try {
      await mutate(`/academic/sessions/${row.id}`, { method: 'PUT', body: JSON.stringify({ is_current: true }) });
      refreshSessions();
    } catch (e: any) { setSErr(e.message || 'Could not update the session'); }
  };

  /* ── programme modal ─────────────────────────────────────────────── */
  const [pModal, setPModal] = useState(false);
  const [pEdit, setPEdit] = useState<ProgramRow | null>(null);
  const [pf, setPf] = useState({ name: '', code: '', duration: '4', sems: '2' });
  const [pErr, setPErr] = useState('');

  const openProgram = (row: ProgramRow | null) => {
    setPEdit(row);
    setPf(row
      ? {
          name: row.name,
          code: row.code,
          duration: String(row.duration_years || 3),
          sems: String(row.semesters_per_year || 2),
        }
      : { name: '', code: '', duration: '4', sems: '2' });
    setPErr('');
    setPModal(true);
  };

  const saveProgram = async () => {
    if (!pf.name.trim()) { setPErr('Programme name is required (e.g. B.Tech)'); return; }
    const duration = parseInt(pf.duration, 10);
    const sems = parseInt(pf.sems, 10);
    if (Number.isNaN(duration) || duration < 1 || duration > 10) { setPErr('Duration must be 1–10 years'); return; }
    if (Number.isNaN(sems) || sems < 1 || sems > 4) { setPErr('Semesters per year must be 1–4'); return; }
    setPErr('');
    try {
      const payload = {
        name: pf.name.trim(),
        code: pf.code.trim().toUpperCase(),
        duration_years: duration,
        semesters_per_year: sems,
      };
      if (pEdit) await mutate(`/academic/programs/${pEdit.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      else await mutate('/academic/programs', { method: 'POST', body: JSON.stringify(payload) });
      setPModal(false);
      refreshPrograms();
    } catch (e: any) { setPErr(e.message || 'Could not save the programme'); }
  };

  const toggleProgramActive = async (row: ProgramRow) => {
    try {
      await mutate(`/academic/programs/${row.id}`, { method: 'PUT', body: JSON.stringify({ active: !row.active }) });
      refreshPrograms();
    } catch (e: any) { setPErr(e.message || 'Could not update the programme'); }
  };

  /* ── branch modal ────────────────────────────────────────────────── */
  const [bModal, setBModal] = useState(false);
  const [bEdit, setBEdit] = useState<BranchRow | null>(null);
  const [bf, setBf] = useState({ name: '', code: '' });
  const [bErr, setBErr] = useState('');

  const openBranch = (row: BranchRow | null) => {
    setBEdit(row);
    setBf(row ? { name: row.name, code: row.code } : { name: '', code: '' });
    setBErr('');
    setBModal(true);
  };

  const saveBranch = async () => {
    const programId = bEdit ? bEdit.program_id : activeProgram?.id;
    if (!programId) { setBErr('Select a programme first'); return; }
    if (!bf.name.trim()) { setBErr('Branch name is required (e.g. Computer Science and Engineering)'); return; }
    setBErr('');
    try {
      const payload = { program_id: programId, name: bf.name.trim(), code: bf.code.trim().toUpperCase() };
      if (bEdit) await mutate(`/academic/branches/${bEdit.id}`, { method: 'PUT', body: JSON.stringify({ name: payload.name, code: payload.code }) });
      else await mutate('/academic/branches', { method: 'POST', body: JSON.stringify(payload) });
      setBModal(false);
      refreshBranches();
    } catch (e: any) { setBErr(e.message || 'Could not save the branch'); }
  };

  const toggleBranchActive = async (row: BranchRow) => {
    try {
      await mutate(`/academic/branches/${row.id}`, { method: 'PUT', body: JSON.stringify({ active: !row.active }) });
      refreshBranches();
    } catch (e: any) { setBErr(e.message || 'Could not update the branch'); }
  };

  /* ── section modal ───────────────────────────────────────────────── */
  const [secModal, setSecModal] = useState(false);
  const [secEdit, setSecEdit] = useState<SectionRow | null>(null);
  const [secf, setSecf] = useState({ year: '1', name: '', branch_id: '' });
  const [secErr, setSecErr] = useState('');

  const openSection = (row: SectionRow | null) => {
    setSecEdit(row);
    setSecf(row
      ? { year: String(row.year), name: row.name, branch_id: row.branch_id || '' }
      : { year: secYear || '1', name: '', branch_id: activeProgram ? (branches.find(b => b.program_id === activeProgram.id)?.id || '') : '' });
    setSecErr('');
    setSecModal(true);
  };

  const saveSection = async () => {
    const programId = secEdit ? secEdit.program_id : activeProgram?.id;
    if (!programId) { setSecErr('Select a programme first'); return; }
    if (!secf.name.trim()) { setSecErr('Section name is required (e.g. A)'); return; }
    const year = parseInt(secf.year, 10);
    if (Number.isNaN(year) || year < 1 || year > 10) { setSecErr('Year must be between 1 and 10'); return; }
    setSecErr('');
    try {
      const payload = {
        program_id: programId,
        branch_id: secf.branch_id || null,
        year,
        name: secf.name.trim().toUpperCase(),
      };
      if (secEdit) await mutate(`/academic/sections/${secEdit.id}`, { method: 'PUT', body: JSON.stringify({ year, name: payload.name }) });
      else await mutate('/academic/sections', { method: 'POST', body: JSON.stringify(payload) });
      setSecModal(false);
      refreshSections();
    } catch (e: any) { setSecErr(e.message || 'Could not save the section'); }
  };

  const toggleSectionActive = async (row: SectionRow) => {
    try {
      await mutate(`/academic/sections/${row.id}`, { method: 'PUT', body: JSON.stringify({ active: !row.active }) });
      refreshSections();
    } catch (e: any) { setSecErr(e.message || 'Could not update the section'); }
  };

  /* ── subject modal ───────────────────────────────────────────────── */
  const [jModal, setJModal] = useState(false);
  const [jEdit, setJEdit] = useState<SubjectRow | null>(null);
  const [jf, setJf] = useState({
    code: '', name: '', credits: '3', year: '1', semester: '1',
    subject_type: 'theory', program_id: '', branch_id: '', session_ids: [] as string[],
  });
  const [jErr, setJErr] = useState('');

  const openSubject = (row: SubjectRow | null) => {
    setJEdit(row);
    setJf(row
      ? {
          code: row.code,
          name: row.name,
          credits: row.credits == null ? '3' : String(row.credits),
          year: row.year == null ? '1' : String(row.year),
          semester: row.semester == null ? '1' : String(row.semester),
          subject_type: row.subject_type || 'theory',
          program_id: row.program_id || '',
          branch_id: row.branch_id || '',
          session_ids: row.session_ids || [],
        }
      : {
          code: '', name: '', credits: '3', year: '1', semester: '1',
          subject_type: 'theory',
          program_id: activeProgram?.id || fProgram || '',
          branch_id: fBranch || '',
          session_ids: fSession ? [fSession] : [],
        });
    setJErr('');
    setJModal(true);
  };

  const saveSubject = async () => {
    if (!jf.code.trim()) { setJErr('Subject code is required (e.g. CS301)'); return; }
    if (!jf.name.trim()) { setJErr('Subject name is required'); return; }
    if (!jf.program_id) { setJErr('Select a programme'); return; }
    const year = parseInt(jf.year, 10);
    const semester = parseInt(jf.semester, 10);
    if (Number.isNaN(year) || year < 1 || year > 10) { setJErr('Academic year must be 1–10'); return; }
    if (Number.isNaN(semester) || semester < 1 || semester > 12) { setJErr('Semester must be 1–12'); return; }
    setJErr('');
    try {
      const payload = {
        code: jf.code.trim().toUpperCase(),
        name: jf.name.trim(),
        program_id: jf.program_id,
        branch_id: jf.branch_id || null,
        year,
        semester,
        subject_type: jf.subject_type,
        credits: parseInt(jf.credits, 10) || 0,
        session_ids: jf.session_ids,
      };
      if (jEdit) await mutate(`/academic/subjects/${jEdit.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      else await mutate('/academic/subjects', { method: 'POST', body: JSON.stringify(payload) });
      setJModal(false);
      refreshSubjects();
    } catch (e: any) { setJErr(e.message || 'Could not save the subject'); }
  };

  const toggleSubjectActive = async (row: SubjectRow) => {
    try {
      await mutate(`/academic/subjects/${row.id}`, { method: 'PUT', body: JSON.stringify({ active: !row.active }) });
      refreshSubjects();
    } catch (e: any) { setJErr(e.message || 'Could not update the subject'); }
  };

  /* ── derived lists ───────────────────────────────────────────────── */
  const programBranches = useMemo(
    () => branches.filter(b => activeProgram && b.program_id === activeProgram.id),
    [branches, activeProgram],
  );
  const programSections = useMemo(() => {
    if (!activeProgram) return [];
    return sections.filter(s =>
      s.program_id === activeProgram.id &&
      (!secYear || String(s.year) === secYear),
    );
  }, [sections, activeProgram, secYear]);

  const branchName = useCallback(
    (id: string | null) => (id ? (branches.find(b => b.id === id)?.name || 'Unknown branch') : 'All branches'),
    [branches],
  );

  const yearOptions = useMemo(() => {
    const p = programs.find(x => x.id === (fProgram || ''));
    return range(1, p ? p.duration_years || 3 : 6);
  }, [programs, fProgram]);
  const semOptions = useMemo(() => {
    const p = programs.find(x => x.id === (fProgram || ''));
    return range(1, p ? p.total_semesters || 6 : 8);
  }, [programs, fProgram]);

  const onFab = () => {
    if (tab === 'sessions') openSession(null);
    else if (tab === 'programs') openProgram(null);
    else openSubject(null);
  };

  /* ── render ──────────────────────────────────────────────────────── */
  return (
    <ErrorBoundary>
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.surface }} edges={['top', 'left', 'right']}>
        <PageHeader
          title="Academic Structure"
          subtitle="Session → Programme → Branch → Year → Semester → Subject"
        />

        <TabSelector
          tabs={[
            { key: 'sessions', label: 'Sessions', badge: sessions.length || undefined },
            { key: 'programs', label: 'Programmes', badge: programs.length || undefined },
            { key: 'subjects', label: 'Subjects', badge: subjects.length || undefined },
          ]}
          activeTab={tab}
          onSelect={(k: string) => setTab(k as any)}
        />

        <AsyncView loading={loading} error={error} onRetry={reload} empty={false}>
          {tab === 'sessions' && (
            <SessionsSection {...{
                makeCurrent, onRefresh, openSession, refreshing, sessions,
            }} />
          )}

          {tab === 'programs' && (
            <ProgramsSection {...{
                activeProgram, branchName, branches, onRefresh, openBranch,
                openProgram, openSection, programBranches, programSections, programs,
                refreshing, secYear, sections, setSecYear, setSelProgram,
                toggleBranchActive, toggleProgramActive, toggleSectionActive,
            }} />
          )}

          {tab === 'subjects' && (
            <SubjectsSection {...{
                branches, fBranch, fProgram, fSem, fSession,
                fYear, onRefresh, openSubject, programs, q,
                refreshing, semOptions, sessions, setFBranch, setFProgram,
                setFSem, setFSession, setFYear, setQ, subjects,
                toggleSubjectActive, yearOptions,
            }} />
          )}
        </AsyncView>

        <Pressable
          testID="am-fab"
          accessibilityLabel={tab === 'sessions' ? 'Add session' : tab === 'programs' ? 'Add programme' : 'Add subject'}
          onPress={onFab}
          style={styles.fab}
         accessibilityRole="button" hitSlop={8}>
          <Plus color={theme.colors.onBrandPrimary} size={26} />
        </Pressable>

        {/* Session modal */}
        <SessionModal {...{
            busy, sEdit, sErr, sModal, saveSession,
            setSModal, setSf, sf,
        }} />

        {/* Programme modal */}
        <ProgramModal {...{
            busy, pEdit, pErr, pModal, pf,
            saveProgram, setPModal, setPf,
        }} />

        {/* Branch modal */}
        <BranchModal {...{
            bEdit, bErr, bModal, bf, busy,
            saveBranch, setBModal, setBf,
        }} />

        {/* Section modal */}
        <SectionModal {...{
            branches, busy, programBranches, saveSection, secEdit,
            secErr, secModal, secf, setSecModal, setSecf,
        }} />

        {/* Subject modal */}
        <SubjectModal {...{
            branches, busy, jEdit, jErr, jModal,
            jf, programs, saveSubject, sessions, setJModal,
            setJf,
        }} />
      </SafeAreaView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute', bottom: 24, right: 20, width: 56, height: 56, borderRadius: 28,
    backgroundColor: theme.colors.brandPrimary, alignItems: 'center', justifyContent: 'center',
    ...theme.shadow.md,
  }
});

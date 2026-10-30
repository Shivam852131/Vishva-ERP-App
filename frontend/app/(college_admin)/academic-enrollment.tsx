import React, { useState, useMemo, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator,
  TextInput, Modal, RefreshControl, KeyboardAvoidingView, Platform, Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Plus, X, Users, BookOpen, Pencil, GraduationCap,
} from 'lucide-react-native';

import { ErrorBoundary } from '@/src/ErrorBoundary';
import { useFetch, useMutate } from '@/src/hooks/useFetch';
import { theme } from '@/src/theme';
import {
  PageHeader, TabSelector, AsyncView, EmptyState, BadgePill, SearchBar, ChipBtn, Card,
} from '@/src/ui';
import { STATUS_TABS } from '@/src/screens/academic-enrollment/constants';
import sharedStyles from '@/src/screens/academic-enrollment/sharedStyles';
import TabContent from '@/src/screens/academic-enrollment/TabContent';
import EnrollFab from '@/src/screens/academic-enrollment/EnrollFab';
import AssignmentSheet from '@/src/screens/academic-enrollment/AssignmentSheet';
import EnrollSheet from '@/src/screens/academic-enrollment/EnrollSheet';
import RosterSheet from '@/src/screens/academic-enrollment/RosterSheet';
import PromoteSheet from '@/src/screens/academic-enrollment/PromoteSheet';

/**
 * Day-to-day academic operations:
 *  • Assignments — assign faculty to a subject + section inside a session, with
 *    backend conflict protection (no double booking unless co-teaching allows it).
 *  • Students — enroll students into the programme structure, build subject
 *    rosters, promote cohorts (history is kept, never rewritten) and withdraw
 *    enrollment softly. Every list is filtered and paginated server-side.
 */

interface SessionRow { id: string; name: string; is_current: boolean }
interface ProgramRow { id: string; code: string; name: string; duration_years: number; total_semesters: number }
interface BranchRow { id: string; program_id: string; name: string; code: string }
interface SectionRow { id: string; program_id: string; branch_id: string | null; year: number; name: string; active?: boolean }
interface SubjectRow {
  id: string; code: string; name: string; program_id: string | null;
  branch_id: string | null; year: number | null; semester: number | null; active: boolean;
}
interface UserRow { id: string; name: string; studentCode?: string }
interface AssignmentRow {
  id: string; session_id: string; course_id: string; course_name: string | null; course_code: string | null;
  program_id: string | null; branch_id: string | null; year: number | null; semester: number | null;
  section_id: string | null; section_name: string | null; faculty_id: string; faculty_name: string | null; active: boolean;
}
interface EnrollmentRow {
  id: string; student_id: string; student_name: string; student_code: string | null;
  program_id: string; branch_id: string | null; year: number; semester: number;
  section_id: string | null; section_name: string | null; status: string; promoted_to: any;
}

const PAGE_SIZE = 25;

export default function AcademicEnrollmentScreen() {
  const [tab, setTab] = useState<'assignments' | 'students'>('assignments');
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState('');

  /* ── structure data shared by both tabs ──────────────────────────── */
  const {
    data: sessionsRaw, loading: loadSessions, error: errSessions, refresh: refreshSessions,
  } = useFetch<SessionRow[]>('/academic/sessions');
  const { data: programsRaw, refresh: refreshPrograms } = useFetch<ProgramRow[]>('/academic/programs');
  const { data: branchesRaw, refresh: refreshBranches } = useFetch<BranchRow[]>('/academic/branches');
  const { data: sectionsRaw, refresh: refreshSections } = useFetch<SectionRow[]>('/academic/sections');
  const { data: subjectsRaw, refresh: refreshSubjects } = useFetch<SubjectRow[]>('/academic/subjects');
  const { data: facultyRaw, refresh: refreshFaculty } = useFetch<UserRow[]>('/admin/users?role=faculty');
  const { data: allStudentsRaw, refresh: refreshAllStudents } = useFetch<UserRow[]>('/admin/users?role=student');
  const { data: settingsRaw, refresh: refreshSettings } = useFetch<{ allowCoTeaching: boolean }>('/academic/settings');

  const sessions = useMemo(() => sessionsRaw || [], [sessionsRaw]);
  const programs = useMemo(() => programsRaw || [], [programsRaw]);
  const branches = useMemo(() => branchesRaw || [], [branchesRaw]);
  const sections = useMemo(() => sectionsRaw || [], [sectionsRaw]);
  const subjects = useMemo(() => subjectsRaw || [], [subjectsRaw]);
  const faculty = useMemo(() => facultyRaw || [], [facultyRaw]);
  const allStudents = useMemo(() => allStudentsRaw || [], [allStudentsRaw]);
  const settings = settingsRaw || { allowCoTeaching: true };

  const { mutate, loading: busy } = useMutate();
  const { mutate: mutateSettings, loading: busySettings } = useMutate();

  /* ── assignments (server-side filtered) ──────────────────────────── */
  const [afSession, setAfSession] = useState('');
  const [afSubject, setAfSubject] = useState('');
  const [afFaculty, setAfFaculty] = useState('');

  const assignmentsPath = useMemo(() => {
    const parts: string[] = [];
    if (afSession) parts.push(`session_id=${afSession}`);
    if (afSubject) parts.push(`course_id=${afSubject}`);
    if (afFaculty) parts.push(`faculty_id=${afFaculty}`);
    return `/academic/assignments${parts.length ? `?${parts.join('&')}` : ''}`;
  }, [afSession, afSubject, afFaculty]);

  const {
    data: assignmentsRaw, loading: loadAssignments, error: errAssignments, refresh: refreshAssignments,
  } = useFetch<AssignmentRow[]>(assignmentsPath);
  const assignments = useMemo(() => assignmentsRaw || [], [assignmentsRaw]);

  /* ── student roster (server-side filtered + paginated) ───────────── */
  const [sfSession, setSfSession] = useState('');
  const [sfProgram, setSfProgram] = useState('');
  const [sfBranch, setSfBranch] = useState('');
  const [sfYear, setSfYear] = useState('');
  const [sfSem, setSfSem] = useState('');
  const [sfSection, setSfSection] = useState('');
  const [sfStatus, setSfStatus] = useState('active');
  const [sq, setSq] = useState('');
  const [page, setPage] = useState(1);

  const rosterPath = useMemo(() => {
    const parts = [`page=${page}`, `pageSize=${PAGE_SIZE}`, `status=${sfStatus}`];
    if (sfSession) parts.push(`session_id=${sfSession}`);
    if (sfProgram) parts.push(`program_id=${sfProgram}`);
    if (sfBranch) parts.push(`branch_id=${sfBranch}`);
    if (sfYear) parts.push(`year=${sfYear}`);
    if (sfSem) parts.push(`semester=${sfSem}`);
    if (sfSection) parts.push(`section_id=${sfSection}`);
    if (sq.trim()) parts.push(`q=${encodeURIComponent(sq.trim())}`);
    return `/academic/enrollments?${parts.join('&')}`;
  }, [page, sfStatus, sfSession, sfProgram, sfBranch, sfYear, sfSem, sfSection, sq]);

  const {
    data: rosterPage, loading: loadRoster, error: errRoster, refresh: refreshRoster,
  } = useFetch<{ items: EnrollmentRow[]; total: number; page: number; pageSize: number }>(rosterPath);

  const roster = useMemo(() => rosterPage?.items || [], [rosterPage]);
  const rosterTotal = rosterPage?.total || 0;
  const totalPages = Math.max(1, Math.ceil(rosterTotal / PAGE_SIZE));

  const setFilter = useCallback((setter: (v: any) => void, value: any) => {
    setter(value);
    setPage(1);
    setNotice('');
  }, []);

  const reloadAll = useCallback(() => {
    refreshSessions();
    refreshPrograms();
    refreshBranches();
    refreshSections();
    refreshSubjects();
    refreshFaculty();
    refreshAllStudents();
    refreshSettings();
    refreshAssignments();
    refreshRoster();
  }, [
    refreshSessions, refreshPrograms, refreshBranches, refreshSections, refreshSubjects,
    refreshFaculty, refreshAllStudents, refreshSettings, refreshAssignments, refreshRoster,
  ]);

  React.useEffect(() => {
    if (refreshing && !loadSessions && !loadAssignments && !loadRoster) setRefreshing(false);
  }, [refreshing, loadSessions, loadAssignments, loadRoster]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    reloadAll();
  }, [reloadAll]);

  /* ── assignment sheet ────────────────────────────────────────────── */
  const [aSheet, setASheet] = useState(false);
  const [aEdit, setAEdit] = useState<AssignmentRow | null>(null);
  const [af2, setAf2] = useState({
    session_id: '', program_id: '', branch_id: '', year: '1', semester: '1',
    course_id: '', section_id: '', faculty_id: '',
  });
  const [aErr, setAErr] = useState('');
  const [confirmDeactivate, setConfirmDeactivate] = useState('');

  const openAssignment = (row: AssignmentRow | null) => {
    setAEdit(row);
    setAf2(row
      ? {
          session_id: row.session_id, program_id: row.program_id || '', branch_id: row.branch_id || '',
          year: row.year ? String(row.year) : '1', semester: row.semester ? String(row.semester) : '1',
          course_id: row.course_id, section_id: row.section_id || '', faculty_id: row.faculty_id,
        }
      : {
          session_id: sfSession || (sessions.find(s => s.is_current)?.id || sessions[0]?.id || ''),
          program_id: sfProgram, branch_id: sfBranch, year: sfYear || '1', semester: sfSem || '1',
          course_id: afSubject, section_id: '', faculty_id: afFaculty,
        });
    setAErr('');
    setASheet(true);
  };

  // Dependent selectors inside the assignment sheet
  const sheetProgram = programs.find(p => p.id === af2.program_id) || null;
  const sheetSubjects = useMemo(() => subjects.filter(s => s.active !== false && (
    (!af2.program_id || s.program_id === af2.program_id) &&
    (!af2.branch_id || !s.branch_id || s.branch_id === af2.branch_id) &&
    (!af2.year || String(s.year) === af2.year) &&
    (!af2.semester || String(s.semester) === af2.semester)
  )), [subjects, af2.program_id, af2.branch_id, af2.year, af2.semester]);
  const sheetSections = useMemo(() => sections.filter(s => s.active !== false && (
    (!af2.program_id || s.program_id === af2.program_id) &&
    (!af2.branch_id || !s.branch_id || s.branch_id === af2.branch_id) &&
    (!af2.year || String(s.year) === af2.year)
  )), [sections, af2.program_id, af2.branch_id, af2.year]);

  const saveAssignment = async () => {
    if (!af2.session_id) { setAErr('Select an academic session'); return; }
    if (!af2.course_id) { setAErr('Select a subject'); return; }
    if (!af2.faculty_id) { setAErr('Select a faculty member'); return; }
    setAErr('');
    try {
      const payload = {
        session_id: af2.session_id,
        course_id: af2.course_id,
        faculty_id: af2.faculty_id,
        section_id: af2.section_id || undefined,
      };
      if (aEdit) await mutate(`/academic/assignments/${aEdit.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      else await mutate('/academic/assignments', { method: 'POST', body: JSON.stringify(payload) });
      setASheet(false);
      refreshAssignments();
      setNotice(aEdit ? 'Assignment updated.' : 'Faculty assigned.');
    } catch (e: any) { setAErr(e.message || 'Could not save the assignment'); }
  };

  const deactivateAssignment = async (row: AssignmentRow) => {
    if (confirmDeactivate !== row.id) { setConfirmDeactivate(row.id); return; }
    setConfirmDeactivate('');
    try {
      await mutate(`/academic/assignments/${row.id}`, { method: 'DELETE' });
      refreshAssignments();
      setNotice('Assignment deactivated (kept for history).');
    } catch (e: any) { setNotice(e.message || 'Could not update the assignment'); }
  };

  const toggleCoTeaching = async (value: boolean) => {
    try {
      await mutateSettings('/academic/settings', { method: 'PUT', body: JSON.stringify({ allowCoTeaching: value }) });
      refreshSettings();
    } catch (e: any) { setNotice(e.message || 'Could not update the policy'); }
  };

  /* ── enroll students sheet ───────────────────────────────────────── */
  const [eSheet, setESheet] = useState(false);
  const [ef, setEf] = useState({
    session_id: '', program_id: '', branch_id: '', year: '1', semester: '1', section_id: '',
  });
  const [eSel, setESel] = useState<string[]>([]);
  const [eq, setEq] = useState('');
  const [eErr, setEErr] = useState('');

  const openEnroll = () => {
    setEf({
      session_id: sfSession || (sessions.find(s => s.is_current)?.id || sessions[0]?.id || ''),
      program_id: sfProgram, branch_id: sfBranch, year: sfYear || '1', semester: sfSem || '1',
      section_id: sfSection,
    });
    setESel([]);
    setEq('');
    setEErr('');
    setESheet(true);
  };

  const enrollSheetSections = useMemo(() => sections.filter(s => s.active !== false && (
    (!ef.program_id || s.program_id === ef.program_id) &&
    (!ef.branch_id || !s.branch_id || s.branch_id === ef.branch_id) &&
    (!ef.year || String(s.year) === ef.year)
  )), [sections, ef.program_id, ef.branch_id, ef.year]);

  const filteredStudents = useMemo(() => {
    const rx = eq.trim().toLowerCase();
    if (!rx) return allStudents;
    return allStudents.filter(s =>
      (s.name || '').toLowerCase().includes(rx) || (s.studentCode || '').toLowerCase().includes(rx));
  }, [allStudents, eq]);

  const saveEnroll = async () => {
    if (!ef.session_id) { setEErr('Select an academic session'); return; }
    if (!ef.program_id) { setEErr('Select a programme'); return; }
    if (!eSel.length) { setEErr('Select at least one student'); return; }
    setEErr('');
    try {
      const res: any = await mutate('/academic/enrollments', {
        method: 'POST',
        body: JSON.stringify({
          session_id: ef.session_id,
          program_id: ef.program_id,
          branch_id: ef.branch_id || undefined,
          year: parseInt(ef.year, 10) || 1,
          semester: parseInt(ef.semester, 10) || 1,
          section_id: ef.section_id || undefined,
          studentIds: eSel,
        }),
      });
      setESheet(false);
      refreshRoster();
      setNotice(`${res?.created ?? 0} enrolled, ${res?.skipped ?? 0} skipped (already enrolled).`);
    } catch (e: any) { setEErr(e.message || 'Could not enroll the students'); }
  };

  /* ── bulk subject roster sheet ───────────────────────────────────── */
  const [sbSheet, setSbSheet] = useState(false);
  const [sbErr, setSbErr] = useState('');

  const openSubjectRoster = () => {
    setSbErr('');
    setSbSheet(true);
  };

  const matchingSubjects = useMemo(() => subjects.filter(s => s.active !== false && (
    (!sfProgram || s.program_id === sfProgram) &&
    (!sfBranch || !s.branch_id || s.branch_id === sfBranch) &&
    (!sfYear || String(s.year) === sfYear) &&
    (!sfSem || String(s.semester) === sfSem)
  )), [subjects, sfProgram, sfBranch, sfYear, sfSem]);

  const saveSubjectRoster = async () => {
    if (!sfProgram) { setSbErr('Select a programme in the filters first'); return; }
    if (!sfYear || !sfSem) { setSbErr('Select a year and semester in the filters first'); return; }
    setSbErr('');
    try {
      const res: any = await mutate('/academic/enrollments/subjects', {
        method: 'POST',
        body: JSON.stringify({
          session_id: sfSession || undefined,
          program_id: sfProgram,
          branch_id: sfBranch || undefined,
          year: parseInt(sfYear, 10),
          semester: parseInt(sfSem, 10),
          section_id: sfSection || undefined,
        }),
      });
      setSbSheet(false);
      setNotice(`Roster built: ${res?.students ?? 0} students × ${res?.subjects ?? 0} subjects — ${res?.created ?? 0} links created, ${res?.skipped ?? 0} already existed.`);
    } catch (e: any) { setSbErr(e.message || 'Could not build the subject roster'); }
  };

  /* ── promote sheet ───────────────────────────────────────────────── */
  const [pSheet, setPSheet] = useState(false);
  const [pf, setPf] = useState({ to_year: '3', to_semester: '5', to_section_id: '' });
  const [pSel, setPSel] = useState<string[]>([]);
  const [pErr, setPErr] = useState('');

  const openPromote = () => {
    const nextYear = (parseInt(sfYear, 10) || 2) + 1;
    setPf({
      to_year: String(nextYear),
      to_semester: String(((nextYear - 1) * 2) + 1),
      to_section_id: '',
    });
    setPSel(roster.filter(r => r.status === 'active').map(r => r.student_id));
    setPErr('');
    setPSheet(true);
  };

  const promoteSections = useMemo(() => sections.filter(s => s.active !== false && (
    (!sfProgram || s.program_id === sfProgram) &&
    (!sfBranch || !s.branch_id || s.branch_id === sfBranch) &&
    String(s.year) === pf.to_year
  )), [sections, sfProgram, sfBranch, pf.to_year]);

  const savePromote = async () => {
    const sessionId = sfSession || sessions.find(s => s.is_current)?.id || sessions[0]?.id || '';
    if (!sessionId) { setPErr('No academic session available'); return; }
    const toYear = parseInt(pf.to_year, 10);
    const toSem = parseInt(pf.to_semester, 10);
    if (Number.isNaN(toYear) || toYear < 1 || toYear > 10) { setPErr('Target year must be 1–10'); return; }
    if (Number.isNaN(toSem) || toSem < 1 || toSem > 12) { setPErr('Target semester must be 1–12'); return; }
    if (!pSel.length) { setPErr('Select at least one student on this page'); return; }
    setPErr('');
    try {
      const res: any = await mutate('/academic/enrollments/promote', {
        method: 'POST',
        body: JSON.stringify({
          session_id: sessionId,
          studentIds: pSel,
          to_year: toYear,
          to_semester: toSem,
          to_section_id: pf.to_section_id || undefined,
        }),
      });
      setPSheet(false);
      refreshRoster();
      setNotice(`${res?.promoted ?? 0} promoted to Year ${toYear} · Sem ${toSem}. Previous enrollment kept as history.`);
    } catch (e: any) { setPErr(e.message || 'Could not promote the students'); }
  };

  /* ── withdraw (soft) ─────────────────────────────────────────────── */
  const [confirmWithdraw, setConfirmWithdraw] = useState('');

  const withdraw = async (row: EnrollmentRow) => {
    if (confirmWithdraw !== row.id) { setConfirmWithdraw(row.id); return; }
    setConfirmWithdraw('');
    try {
      await mutate(`/academic/enrollments/${row.id}`, { method: 'DELETE' });
      refreshRoster();
      setNotice(`${row.student_name} withdrawn (record kept for history).`);
    } catch (e: any) { setNotice(e.message || 'Could not withdraw the student'); }
  };

  /* ── name joins for the assignment list ──────────────────────────── */
  const programName = useCallback((id: string | null) => (id ? (programs.find(p => p.id === id)?.name || null) : null), [programs]);
  const branchCode = useCallback((id: string | null) => (id ? (branches.find(b => b.id === id)?.code || null) : null), [branches]);
  const sessionName = useCallback((id: string) => (sessions.find(s => s.id === id)?.name || null), [sessions]);

  const loading = tab === 'assignments'
    ? loadAssignments || loadSessions
    : loadRoster || loadSessions;
  const error = tab === 'assignments'
    ? errAssignments || errSessions
    : errRoster || errSessions;

  return (
    <ErrorBoundary>
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.surface }} edges={['top', 'left', 'right']}>
        <PageHeader
          title="Enrollment & Faculty"
          subtitle="Assign faculty to classes · manage student enrollments"
        />

        <TabSelector
          tabs={[
            { key: 'assignments', label: 'Assignments', badge: assignments.length || undefined },
            { key: 'students', label: 'Students', badge: rosterTotal || undefined },
          ]}
          activeTab={tab}
          onSelect={(k: string) => setTab(k as any)}
        />

        <TabContent {...{
            afFaculty, afSession, afSubject, assignments, branchCode,
            branches, busySettings, confirmDeactivate, confirmWithdraw, deactivateAssignment,
            error, faculty, loading, notice, onRefresh,
            openAssignment, openEnroll, openPromote, openSubjectRoster, page,
            programName, programs, refreshing, reloadAll, roster,
            rosterTotal, sections, sessionName, sessions, setAfFaculty,
            setAfSession, setAfSubject, setFilter, setNotice, setPage,
            setSfBranch, setSfProgram, setSfSection, setSfSem, setSfSession,
            setSfStatus, setSfYear, setSq, settings, sfBranch,
            sfProgram, sfSection, sfSem, sfSession, sfStatus,
            sfYear, sq, subjects, tab, toggleCoTeaching,
            totalPages, withdraw,
        }} />

        <EnrollFab {...{
            assignments, faculty, openAssignment, openEnroll, tab,
        }} />

        {/* Assignment sheet */}
        <AssignmentSheet {...{
            aEdit, aErr, aSheet, af2, branches,
            busy, faculty, programs, saveAssignment, sessions,
            setASheet, setAf2, sheetProgram, sheetSections, sheetSubjects,
            subjects,
        }} />

        {/* Enroll students sheet */}
        <EnrollSheet {...{
            allStudents, busy, eErr, eSel, eSheet,
            ef, enrollSheetSections, eq, filteredStudents, programs,
            saveEnroll, sessions, setESel, setESheet, setEf,
            setEq,
        }} />

        {/* Subject roster sheet */}
        <RosterSheet {...{
            branchCode, busy, matchingSubjects, programs, roster,
            rosterTotal, saveSubjectRoster, sbErr, sbSheet, sections,
            setSbSheet, sfBranch, sfProgram, sfSection, sfSem,
            sfYear,
        }} />

        {/* Promote sheet */}
        <PromoteSheet {...{
            busy, pErr, pSel, pSheet, page,
            pf, promoteSections, roster, savePromote, setPSel,
            setPSheet, setPf,
        }} />
      </SafeAreaView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({

});

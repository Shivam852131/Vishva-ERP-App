import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  TextInput,
  RefreshControl,
  Modal,
  Alert,
  ActivityIndicator,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from '@/src/components/LinearGradient';
import { theme } from '@/src/theme';
import { useFetch, useMutate } from '@/src/hooks/useFetch';
import { useAuth } from '@/src/providers/AuthContext';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import type { Hostel, Grievance, HostelAllocation, GatePass, ParentDashboardData } from '@/src/types';
import {
  Building2,
  Bed,
  UtensilsCrossed,
  Wrench,
  Phone,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ChevronDown,
  ChevronUp,
  X,
  Shield,
  DoorOpen,
  Send,
  Search,
  Plus,
  Pencil,
  Trash2,
  Users,
  GraduationCap,
  Sparkles,
  QrCode,
  Calendar,
} from 'lucide-react-native';
import Animated, { FadeInUp, SlideInRight } from 'react-native-reanimated';
import { AsyncView, PageHeader } from '@/src/ui';
import { confirmDestructive } from '@/src/utils/confirm';
import { MESS_MENU, COMPLAINT_CATEGORIES, AMENITIES_LIST } from '@/src/screens/hostel/constants';
import sharedStyles from '@/src/screens/hostel/sharedStyles';
import AdminHero from '@/src/screens/hostel/AdminHero';
import StudentHero from '@/src/screens/hostel/StudentHero';
import SegmentedTabs from '@/src/screens/hostel/SegmentedTabs';
import HostelsTab from '@/src/screens/hostel/HostelsTab';
import AllocationsTab from '@/src/screens/hostel/AllocationsTab';
import GatePassesTab from '@/src/screens/hostel/GatePassesTab';
import MaintenanceTab from '@/src/screens/hostel/MaintenanceTab';
import MyRoomTab from '@/src/screens/hostel/MyRoomTab';
import MessTab from '@/src/screens/hostel/MessTab';
import HostelModal from '@/src/screens/hostel/HostelModal';
import AssignModal from '@/src/screens/hostel/AssignModal';
import GatePassModal from '@/src/screens/hostel/GatePassModal';
import ComplaintModal from '@/src/screens/hostel/ComplaintModal';

export default function HostelManagementScreen() {
  const { user } = useAuth();
  const isAdmin = ['college_admin', 'super_admin', 'warden'].includes(user?.role || '');
  const isParent = user?.role === 'parent';

  // Tabs
  // Admin: 'hostels' | 'allocations' | 'gatepasses' | 'maintenance' | 'mess'
  // Student: 'myroom' | 'overview' | 'gatepass' | 'complaints' | 'mess'
  // Parent: 'myroom' | 'gatepass' | 'mess'
  const defaultTab = isAdmin ? 'hostels' : 'myroom';
  const [tab, setTab] = useState<string>(defaultTab);
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [expandedHostel, setExpandedHostel] = useState<string | null>(null);

  // Student Gate Pass Form Modal
  const [showGatePassModal, setShowGatePassModal] = useState(false);
  const [gateReason, setGateReason] = useState('');
  const [gateDestination, setGateDestination] = useState('');
  const [gateOutTime, setGateOutTime] = useState('');
  const [gateReturn, setGateReturn] = useState('');

  // Student Complaint Modal
  const [showComplaintModal, setShowComplaintModal] = useState(false);
  const [compTitle, setCompTitle] = useState('');
  const [compDesc, setCompDesc] = useState('');
  const [compCategory, setCompCategory] = useState('Plumbing');
  const [compPriority, setCompPriority] = useState<'low' | 'medium' | 'high'>('medium');

  // Admin Hostel Create/Edit Modal
  const [showHostelModal, setShowHostelModal] = useState(false);
  const [editHostelId, setEditHostelId] = useState<string | null>(null);
  const [hostelName, setHostelName] = useState('');
  const [hostelType, setHostelType] = useState('Boys');
  const [hostelRooms, setHostelRooms] = useState('50');
  const [hostelWarden, setHostelWarden] = useState('');
  const [hostelContact, setHostelContact] = useState('');
  const [hostelAmenities, setHostelAmenities] = useState<string[]>(['WiFi', 'Power Backup', 'Mess', 'Hot Water']);

  // Admin Assign Bed Modal
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [assignHostelId, setAssignHostelId] = useState('');
  const [assignStudentQuery, setAssignStudentQuery] = useState('');
  const [assignRoom, setAssignRoom] = useState('');
  const [assignBed, setAssignBed] = useState('Bed A');

  // API Data
  const { data: hostels, loading: hostelsLoading, error: hostelsError, refresh: refreshHostels } = useFetch<Hostel[]>('/hostels');
  const { data: allocations, loading: allocsLoading, error: allocsError, refresh: refreshAllocs } = useFetch<HostelAllocation[]>('/hostel/allocations');
  const { data: gatePasses, loading: gateLoading, error: gateError, refresh: refreshGatePasses } = useFetch<GatePass[]>('/gate-passes');
  const { data: grievances, loading: grievLoading, error: grievError, refresh: refreshGrievances } = useFetch<Grievance[]>('/grievances');
  const { data: parentData, refresh: refreshParent } = useFetch<ParentDashboardData>(isParent ? '/parent/dashboard' : null);
  const { data: hostelStats, refresh: refreshHostelStats } = useFetch<any>(isAdmin ? '/hostel/stats' : null);
  const { data: messMenuResp, refresh: refreshMessMenu } = useFetch<any>('/hostel/mess-menu');

  const { mutate: createHostelApi, loading: savingHostel } = useMutate();
  const { mutate: deleteHostelApi, loading: deletingHostel } = useMutate();
  const { mutate: assignBedApi, loading: assigningBed } = useMutate();
  const { mutate: deallocateApi, loading: deallocating } = useMutate();
  const { mutate: gatePassSubmitApi, loading: submittingGatePass } = useMutate();
  const { mutate: gatePassReviewApi, loading: reviewingGatePass } = useMutate();
  const { mutate: submitComplaintApi, loading: submittingComp } = useMutate();
  const { mutate: updateComplaintApi, loading: updatingComp } = useMutate();

  const hostelsSafe = useMemo(() => (Array.isArray(hostels) ? hostels : []), [hostels]);
  const allocsSafe = useMemo(() => (Array.isArray(allocations) ? allocations : []), [allocations]);
  const gatePassesSafe = useMemo(() => (Array.isArray(gatePasses) ? gatePasses : []), [gatePasses]);
  const grievancesSafe = useMemo(() => (Array.isArray(grievances) ? grievances : []), [grievances]);

  // Active student allocation
  const myAlloc = useMemo(() => {
    if (!allocsSafe.length) return null;
    return allocsSafe.find((a) => a.active) || allocsSafe[0];
  }, [allocsSafe]);

  const allocatedHostel = useMemo(() => {
    if (!myAlloc) return null;
    return hostelsSafe.find((h) => h.id === myAlloc.hostel_id || (h as any)._id === myAlloc.hostel_id) || null;
  }, [myAlloc, hostelsSafe]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([
      refreshHostels(),
      refreshAllocs(),
      refreshGatePasses(),
      refreshGrievances(),
      refreshMessMenu(),
      isAdmin && refreshHostelStats ? refreshHostelStats() : Promise.resolve(),
      isParent && refreshParent ? refreshParent() : Promise.resolve(),
    ]);
    setRefreshing(false);
  }, [refreshHostels, refreshAllocs, refreshGatePasses, refreshGrievances, refreshMessMenu, refreshHostelStats, refreshParent, isAdmin, isParent]);

  // Filtered Hostels
  const filteredHostels = useMemo(() => {
    return hostelsSafe.filter((h) => {
      if (!search) return true;
      const q = search.toLowerCase();
      return (
        h.name.toLowerCase().includes(q) ||
        h.type.toLowerCase().includes(q) ||
        h.warden_name.toLowerCase().includes(q)
      );
    });
  }, [hostelsSafe, search]);

  // Overall Stats
  const totalHostels = typeof hostelStats?.total_hostels === 'number' ? hostelStats.total_hostels : hostelsSafe.length;
  const totalRooms = typeof hostelStats?.total_rooms === 'number' ? hostelStats.total_rooms : hostelsSafe.reduce((s, h) => s + (h.total_rooms || 0), 0);
  const totalBeds = typeof hostelStats?.total_beds === 'number' ? hostelStats.total_beds : 0;
  const occupiedBeds = typeof hostelStats?.occupied_beds === 'number' ? hostelStats.occupied_beds : allocsSafe.filter((a) => a.active).length;
  const pendingGatePasses = gatePassesSafe.filter((g) => g.status === 'pending');
  const openComplaints = grievancesSafe.filter((g) => g.status === 'open' || g.status === 'in_progress');

  // Handlers
  const handleOpenAddHostel = () => {
    setEditHostelId(null);
    setHostelName('');
    setHostelType('Boys');
    setHostelRooms('50');
    setHostelWarden('');
    setHostelContact('');
    setHostelAmenities(['WiFi', 'Power Backup', 'Mess', 'Hot Water']);
    setShowHostelModal(true);
  };

  const handleOpenEditHostel = (h: Hostel) => {
    setEditHostelId(h.id);
    setHostelName(h.name);
    setHostelType(h.type || 'Boys');
    setHostelRooms(String(h.total_rooms || 50));
    setHostelWarden(h.warden_name || '');
    setHostelContact(h.contact || '');
    setHostelAmenities(h.amenities || ['WiFi', 'Power Backup']);
    setShowHostelModal(true);
  };

  const handleSaveHostel = async () => {
    if (!hostelName.trim()) {
      Alert.alert('Missing Field', 'Hostel name is required.');
      return;
    }
    const payload = {
      name: hostelName.trim(),
      type: hostelType,
      total_rooms: parseInt(hostelRooms, 10) || 50,
      warden_name: hostelWarden.trim(),
      contact: hostelContact.trim(),
      amenities: hostelAmenities,
    };
    try {
      if (editHostelId) {
        await createHostelApi(`/hostels/${editHostelId}`, { method: 'PUT', body: JSON.stringify(payload) });
        Alert.alert('Updated', 'Hostel details updated.');
      } else {
        await createHostelApi('/hostels', { method: 'POST', body: JSON.stringify(payload) });
        Alert.alert('Created', 'New hostel block added.');
      }
      setShowHostelModal(false);
      onRefresh();
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not save hostel.');
    }
  };

  const handleDeleteHostel = (h: Hostel) => {
    confirmDestructive({
      title: 'Delete Hostel',
      message: `Are you sure you want to remove "${h.name}"?`,
      onConfirm: async () => {
        try {
          await deleteHostelApi(`/hostels/${h.id}`, { method: 'DELETE' });
          Alert.alert('Deleted', 'Hostel removed.');
          onRefresh();
        } catch (e: any) {
          Alert.alert('Cannot Delete', e?.message || 'Hostel has active resident allocations.');
        }
      },
    });
  };

  const handleAdminAssignBed = async () => {
    if (!assignHostelId || !assignStudentQuery.trim() || !assignRoom.trim()) {
      Alert.alert('Missing Info', 'Please select hostel, enter student ID, and specify room number.');
      return;
    }
    try {
      await assignBedApi('/hostel/allocations/admin-assign', {
        method: 'POST',
        body: JSON.stringify({
          hostel_id: assignHostelId,
          student_id: assignStudentQuery.trim(),
          room: assignRoom.trim(),
          bed: assignBed,
        }),
      });
      setShowAssignModal(false);
      setAssignStudentQuery('');
      setAssignRoom('');
      Alert.alert('Success', 'Student allocated to room successfully.');
      onRefresh();
    } catch (e: any) {
      Alert.alert('Allocation Failed', e?.message || 'Could not allocate room.');
    }
  };

  const handleDeallocate = (alloc: HostelAllocation) => {
    confirmDestructive({
      title: 'Deallocate Student',
      message: `Vacate room for ${alloc.student_name}?`,
      confirmLabel: 'Vacate Bed',
      onConfirm: async () => {
        try {
          await deallocateApi(`/hostels/${alloc.hostel_id}/deallocate`, {
            method: 'POST',
            body: JSON.stringify({ student_id: alloc.student_id }),
          });
          Alert.alert('Vacated', 'Room deallocated successfully.');
          onRefresh();
        } catch (e: any) {
          Alert.alert('Error', e?.message || 'Could not vacate bed.');
        }
      },
    });
  };

  const handleApplyGatePass = async () => {
    if (!gateReason.trim() || !gateOutTime.trim()) {
      Alert.alert('Missing Info', 'Reason and Out Time are required.');
      return;
    }
    try {
      await gatePassSubmitApi('/gate-passes', {
        method: 'POST',
        body: JSON.stringify({
          hostel_id: myAlloc?.hostel_id || hostelsSafe[0]?.id || '',
          reason: gateReason.trim(),
          destination: gateDestination.trim(),
          out_time: gateOutTime.trim(),
          expected_return: gateReturn.trim(),
        }),
      });
      setShowGatePassModal(false);
      setGateReason('');
      setGateDestination('');
      setGateOutTime('');
      setGateReturn('');
      Alert.alert('Submitted', 'Gate pass request sent to Warden for authorization.');
      onRefresh();
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not submit gate pass.');
    }
  };

  const handleReviewGatePass = async (passId: string, approve: boolean) => {
    try {
      const endpoint = approve ? `/gate-passes/${passId}/approve` : `/gate-passes/${passId}/reject`;
      await gatePassReviewApi(endpoint, { method: 'POST', body: JSON.stringify({ review_note: approve ? 'Authorized' : 'Declined' }) });
      Alert.alert(approve ? 'Approved' : 'Rejected', `Gate pass request has been ${approve ? 'approved' : 'rejected'}.`);
      onRefresh();
    } catch (e: any) {
      Alert.alert('Action Failed', e?.message || 'Could not update gate pass.');
    }
  };

  const handleSubmitComplaint = async () => {
    if (!compTitle.trim() || !compDesc.trim()) {
      Alert.alert('Missing Info', 'Please provide a title and description for maintenance.');
      return;
    }
    try {
      await submitComplaintApi('/grievances', {
        method: 'POST',
        body: JSON.stringify({
          category: 'hostel',
          subject: `[${compCategory}] ${compTitle.trim()}`,
          description: compDesc.trim(),
          priority: compPriority,
        }),
      });
      setShowComplaintModal(false);
      setCompTitle('');
      setCompDesc('');
      Alert.alert('Ticket Lodged', 'Maintenance ticket submitted. Campus staff has been notified.');
      onRefresh();
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not lodge ticket.');
    }
  };

  const handleResolveComplaint = async (c: Grievance) => {
    try {
      await updateComplaintApi(`/grievances/${c.id}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'resolved', note: 'Issue inspected and fixed.' }),
      });
      Alert.alert('Resolved', 'Maintenance ticket closed.');
      onRefresh();
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not resolve ticket.');
    }
  };

  return (
    <ErrorBoundary>
      <SafeAreaView edges={['top']} style={styles.safeArea}>
        {/* HEADER */}
        <PageHeader
          title={
            isAdmin ? 'Hostel Executive Center' : isParent ? 'Ward Residence' : 'Hostel & Residential Life'
          }
          subtitle={
            isAdmin
              ? 'Hostels, allocations, gate pass approvals & repairs'
              : isParent
              ? 'Hostel room status, warden contact & gate pass history'
              : 'Room allocations, gate pass desk, maintenance & mess'
          }
          backgroundColor={theme.colors.surfaceSecondary}
          style={{ borderBottomWidth: 1, borderBottomColor: theme.colors.border }}
          testID="back-btn"
          rightAction={
            isAdmin ? (
              <Pressable
                testID="admin-add-hostel-btn"
                onPress={handleOpenAddHostel}
                style={styles.headerActionBtn}
               accessibilityLabel="Add Hostel" accessibilityRole="button">
                <Plus size={18} color={theme.colors.white} />
                <Text style={styles.headerActionText}>Add Hostel</Text>
              </Pressable>
            ) : null
          }
        />

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.brandPrimary} />}
        >
          {/* 1. ADMIN HERO KPI GRID */}
          {isAdmin && (
            <AdminHero {...{
                occupiedBeds, openComplaints, pendingGatePasses, totalHostels, totalRooms, totalBeds,
            }} />
          )}

          {/* 2. STUDENT / PARENT HERO RESIDENCE CARD */}
          {!isAdmin && (
            <StudentHero {...{
                allocatedHostel, isParent, myAlloc,
            }} />
          )}

          {/* 3. SEGMENTED TABS */}
          <SegmentedTabs {...{
              allocations, hostels, isAdmin, isParent, pendingGatePasses,
              setTab, tab,
          }} />

          {/* ════════════════════════════════════════════════════════════
              TAB: HOSTELS & ROOMS (ADMIN)
             ════════════════════════════════════════════════════════════ */}
          {tab === 'hostels' && isAdmin && (
            <HostelsTab {...{
                expandedHostel, filteredHostels, handleDeleteHostel, handleOpenEditHostel, hostels,
                hostelsError, hostelsLoading, refreshHostels, search, setExpandedHostel,
                setSearch,
            }} />
          )}

          {/* ════════════════════════════════════════════════════════════
              TAB: ALLOCATIONS (ADMIN)
             ════════════════════════════════════════════════════════════ */}
          {tab === 'allocations' && isAdmin && (
            <AllocationsTab {...{
                allocations, allocsError, allocsLoading, allocsSafe, handleDeallocate,
                hostels, hostelsSafe, refreshAllocs, setAssignHostelId, setAssignRoom,
                setAssignStudentQuery, setShowAssignModal,
            }} />
          )}

          {/* ════════════════════════════════════════════════════════════
              TAB: GATE PASSES (ADMIN & STUDENT & PARENT)
             ════════════════════════════════════════════════════════════ */}
          {(tab === 'gatepasses' || tab === 'gatepass') && (
            <GatePassesTab {...{
                gateError, gateLoading, gatePasses, gatePassesSafe, handleReviewGatePass,
                isAdmin, isParent, pendingGatePasses, refreshGatePasses, setShowGatePassModal,
            }} />
          )}

          {/* ════════════════════════════════════════════════════════════
              TAB: MAINTENANCE & REPAIRS (ADMIN & STUDENT)
             ════════════════════════════════════════════════════════════ */}
          {(tab === 'maintenance' || tab === 'complaints') && (
            <MaintenanceTab {...{
                grievError, grievLoading, grievances, grievancesSafe, handleResolveComplaint,
                isAdmin, refreshGrievances, setShowComplaintModal,
            }} />
          )}

          {/* ════════════════════════════════════════════════════════════
              TAB: MY ROOM (STUDENT / PARENT)
             ════════════════════════════════════════════════════════════ */}
          {tab === 'myroom' && (
            <MyRoomTab {...{
                myAlloc, user,
            }} />
          )}

          {/* ════════════════════════════════════════════════════════════
              TAB: MESS MENU (ALL ROLES)
             ════════════════════════════════════════════════════════════ */}
          {tab === 'mess' && (
            <MessTab menu={messMenuResp?.menu} />
          )}
        </ScrollView>

        {/* ════════════════════════════════════════════════════════════
            ADMIN: ADD / EDIT HOSTEL MODAL
           ════════════════════════════════════════════════════════════ */}
        <HostelModal {...{
            editHostelId, handleSaveHostel, hostelContact, hostelName, hostelRooms,
            hostelType, hostelWarden, savingHostel, setHostelContact, setHostelName,
            setHostelRooms, setHostelType, setHostelWarden, setShowHostelModal, showHostelModal,
        }} />

        {/* ════════════════════════════════════════════════════════════
            ADMIN: ASSIGN BED MODAL
           ════════════════════════════════════════════════════════════ */}
        <AssignModal {...{
            assignBed, assignHostelId, assignRoom, assignStudentQuery, assigningBed,
            handleAdminAssignBed, hostelsSafe, setAssignBed, setAssignHostelId, setAssignRoom,
            setAssignStudentQuery, setShowAssignModal, showAssignModal,
        }} />

        {/* ════════════════════════════════════════════════════════════
            STUDENT: APPLY GATE PASS MODAL
           ════════════════════════════════════════════════════════════ */}
        <GatePassModal {...{
            gateDestination, gateOutTime, gateReason, gateReturn, handleApplyGatePass,
            setGateDestination, setGateOutTime, setGateReason, setGateReturn, setShowGatePassModal,
            showGatePassModal, submittingGatePass,
        }} />

        {/* ════════════════════════════════════════════════════════════
            STUDENT: LODGE MAINTENANCE TICKET MODAL
           ════════════════════════════════════════════════════════════ */}
        <ComplaintModal {...{
            compCategory, compDesc, compTitle, handleSubmitComplaint, setCompCategory,
            setCompDesc, setCompTitle, setShowComplaintModal, showComplaintModal, submittingComp,
        }} />
      </SafeAreaView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: theme.colors.surface },
  headerActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.colors.teal600,
    paddingHorizontal: theme.screen.pad(12),
    paddingVertical: 7,
    borderRadius: theme.radius.pill,
  },
  headerActionText: { color: theme.colors.white, fontSize: 12, fontWeight: '700' },
  scrollContent: { padding: theme.screen.pad(theme.spacing.lg), paddingBottom: 48 }
});

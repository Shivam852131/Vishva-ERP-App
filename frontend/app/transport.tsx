import React, { useState, useCallback, useMemo, useEffect } from 'react';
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
import type {
  TransportRoute,
  TransportEnrollment,
  TransportStats,
  TransportStudentPassenger,
  ParentDashboardData,
} from '@/src/types';
import {
  Bus,
  MapPin,
  Clock,
  User,
  Phone,
  CheckCircle2,
  AlertTriangle,
  Search,
  Plus,
  Pencil,
  Trash2,
  X,
  Shield,
  Send,
  Navigation,
  QrCode,
  Users,
  Sparkles,
  Radio,
  ChevronRight,
  ShieldCheck,
  Calendar,
} from 'lucide-react-native';
import Animated, { FadeInUp, SlideInRight } from 'react-native-reanimated';
import { subscribeRealtime } from '@/src/realtime/socket';
import { AsyncView, EmptyState, PageHeader } from '@/src/ui';
import { confirmDestructive } from '@/src/utils/confirm';
import sharedStyles from '@/src/screens/transport/sharedStyles';
import AdminHero from '@/src/screens/transport/AdminHero';
import StudentHero from '@/src/screens/transport/StudentHero';
import SegmentedTabs from '@/src/screens/transport/SegmentedTabs';
import RoutesTab from '@/src/screens/transport/RoutesTab';
import TelemetryTab from '@/src/screens/transport/TelemetryTab';
import ManifestTab from '@/src/screens/transport/ManifestTab';
import MyBusTab from '@/src/screens/transport/MyBusTab';
import RouteModal from '@/src/screens/transport/RouteModal';
import EnrollModal from '@/src/screens/transport/EnrollModal';
import BroadcastModal from '@/src/screens/transport/BroadcastModal';

export default function TransportScreen() {
  const { user } = useAuth();
  const isAdmin = ['college_admin', 'super_admin', 'transport'].includes(user?.role || '');
  const isParent = user?.role === 'parent';

  // Tabs
  // Admin: 'routes' | 'telemetry' | 'manifest'
  // Student: 'mybus' | 'tracker' | 'routes' | 'helpline'
  // Parent: 'mybus' | 'tracker' | 'routes'
  const defaultTab = isAdmin ? 'routes' : 'mybus';
  const [tab, setTab] = useState<string>(defaultTab);
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [selectedRouteId, setSelectedRouteId] = useState<string>('');

  // Modals
  const [showEnrollModal, setShowEnrollModal] = useState(false);
  const [enrollRoute, setEnrollRoute] = useState<TransportRoute | null>(null);
  const [selectedStop, setSelectedStop] = useState('');

  // Admin Route Create/Edit Modal
  const [showRouteModal, setShowRouteModal] = useState(false);
  const [editRouteId, setEditRouteId] = useState<string | null>(null);
  const [formRouteName, setFormRouteName] = useState('');
  const [formVehicleNo, setFormVehicleNo] = useState('');
  const [formDriverName, setFormDriverName] = useState('');
  const [formDriverPhone, setFormDriverPhone] = useState('');
  const [formCapacity, setFormCapacity] = useState('45');
  const [formMorningTime, setFormMorningTime] = useState('07:30 AM');
  const [formEveningTime, setFormEveningTime] = useState('04:30 PM');
  const [formStopsText, setFormStopsText] = useState('City Center (07:00), Metro Gate 3 (07:15), Campus (07:45)');

  // Admin Broadcast Modal
  const [showBroadcastModal, setShowBroadcastModal] = useState(false);
  const [broadcastRouteId, setBroadcastRouteId] = useState('');
  const [broadcastDelay, setBroadcastDelay] = useState('15');
  const [broadcastMsg, setBroadcastMsg] = useState('');

  // API Data
  const { data: stats, refresh: refreshStats } = useFetch<TransportStats>(isAdmin ? '/transport/stats' : null);
  const { data: routes, loading: routesLoading, error: routesError, refresh: refreshRoutes } = useFetch<TransportRoute[]>('/transport/routes');
  const { data: myRoute, loading: myRouteLoading, refresh: refreshMyRoute } = useFetch<TransportEnrollment>('/transport/my-route');
  const { data: parentData, refresh: refreshParent } = useFetch<ParentDashboardData>(isParent ? '/parent/dashboard' : null);
  const { data: passengers, loading: passLoading, error: passError, refresh: refreshPassengers } = useFetch<TransportStudentPassenger[]>(
    isAdmin && selectedRouteId ? `/transport/routes/${selectedRouteId}/students` : null
  );
  const { data: liveFleetResp, refresh: refreshLiveFleet } = useFetch<{ fleet?: any[] }>('/transport/live-fleet');
  const liveFleet = useMemo(() => (Array.isArray(liveFleetResp?.fleet) ? liveFleetResp.fleet : []), [liveFleetResp]);

  const { mutate: enrollApi, loading: enrolling } = useMutate();
  const { mutate: deEnrollApi, loading: deEnrolling } = useMutate();
  const { mutate: saveRouteApi, loading: savingRoute } = useMutate();
  const { mutate: deleteRouteApi, loading: deletingRoute } = useMutate();
  const { mutate: broadcastApi, loading: broadcasting } = useMutate();

  const routesSafe = useMemo(() => (Array.isArray(routes) ? routes : []), [routes]);
  const passengersSafe = useMemo(() => (Array.isArray(passengers) ? passengers : []), [passengers]);

  useEffect(() => {
    if (routesSafe.length > 0 && !selectedRouteId) {
      setSelectedRouteId(routesSafe[0].id);
    }
  }, [routesSafe, selectedRouteId]);

  useEffect(() => {
    const unsub1 = subscribeRealtime<any>('transport:enrolled', () => {
      refreshRoutes();
      refreshMyRoute();
      refreshLiveFleet();
      if (refreshStats) refreshStats();
    });
    const unsub2 = subscribeRealtime<any>('transport:deenrolled', () => {
      refreshRoutes();
      refreshMyRoute();
      refreshLiveFleet();
      if (refreshStats) refreshStats();
    });
    const unsub3 = subscribeRealtime<any>('transport:delay_broadcast', (data) => {
      Alert.alert('Transit Alert', `${data?.route_name || 'Route'}: ${data?.message || 'Delay reported'}`);
    });
    return () => {
      unsub1();
      unsub2();
      unsub3();
    };
  }, [refreshRoutes, refreshMyRoute, refreshLiveFleet, refreshStats]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([
      refreshRoutes(),
      refreshMyRoute(),
      refreshLiveFleet(),
      isAdmin && refreshStats ? refreshStats() : Promise.resolve(),
      isAdmin && refreshPassengers ? refreshPassengers() : Promise.resolve(),
      isParent && refreshParent ? refreshParent() : Promise.resolve(),
    ]);
    setRefreshing(false);
  }, [refreshRoutes, refreshMyRoute, refreshLiveFleet, refreshStats, refreshPassengers, refreshParent, isAdmin, isParent]);

  // Filtered routes
  const filteredRoutes = useMemo(() => {
    return routesSafe.filter((r) => {
      if (!search) return true;
      const q = search.toLowerCase();
      return (
        r.route_name.toLowerCase().includes(q) ||
        r.vehicle_number.toLowerCase().includes(q) ||
        r.driver_name.toLowerCase().includes(q) ||
        r.stops.some((s) => s.name.toLowerCase().includes(q))
      );
    });
  }, [routesSafe, search]);

  // Handlers
  const handleOpenAddRoute = () => {
    setEditRouteId(null);
    setFormRouteName('');
    setFormVehicleNo('');
    setFormDriverName('');
    setFormDriverPhone('');
    setFormCapacity('45');
    setFormMorningTime('07:30 AM');
    setFormEveningTime('04:30 PM');
    setFormStopsText('Sector 62 (07:10), Botanical Garden (07:25), Campus (07:50)');
    setShowRouteModal(true);
  };

  const handleOpenEditRoute = (r: TransportRoute) => {
    setEditRouteId(r.id);
    setFormRouteName(r.route_name);
    setFormVehicleNo(r.vehicle_number);
    setFormDriverName(r.driver_name || '');
    setFormDriverPhone(r.driver_phone || '');
    setFormCapacity(String(r.capacity || 45));
    setFormMorningTime(r.morning_time || '07:30 AM');
    setFormEveningTime(r.evening_time || '04:30 PM');
    const stopsStr = (r.stops || []).map((s) => `${s.name} (${s.time})`).join(', ');
    setFormStopsText(stopsStr || 'Campus (08:00)');
    setShowRouteModal(true);
  };

  const parseStops = (text: string) => {
    const raw = text.split(',');
    return raw
      .map((item) => {
        const match = item.trim().match(/^(.*?)\s*\((.*?)\)$/);
        if (match) {
          return { name: match[1].trim(), time: match[2].trim() };
        }
        return { name: item.trim(), time: '07:30 AM' };
      })
      .filter((s) => s.name.length > 0);
  };

  const handleSaveRoute = async () => {
    if (!formRouteName.trim() || !formVehicleNo.trim()) {
      Alert.alert('Missing Info', 'Route name and Vehicle number are mandatory.');
      return;
    }
    const stops = parseStops(formStopsText);
    const payload = {
      route_name: formRouteName.trim(),
      vehicle_number: formVehicleNo.trim(),
      driver_name: formDriverName.trim(),
      driver_phone: formDriverPhone.trim(),
      capacity: parseInt(formCapacity, 10) || 45,
      morning_time: formMorningTime.trim(),
      evening_time: formEveningTime.trim(),
      stops,
    };
    try {
      if (editRouteId) {
        await saveRouteApi(`/transport/routes/${editRouteId}`, { method: 'PUT', body: JSON.stringify(payload) });
        Alert.alert('Updated', 'Route configuration updated.');
      } else {
        await saveRouteApi('/transport/routes', { method: 'POST', body: JSON.stringify(payload) });
        Alert.alert('Created', 'New bus route added to college fleet.');
      }
      setShowRouteModal(false);
      onRefresh();
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not save route.');
    }
  };

  const handleDeleteRoute = (r: TransportRoute) => {
    confirmDestructive({
      title: 'Delete Route',
      message: `Are you sure you want to remove "${r.route_name}"?`,
      onConfirm: async () => {
        try {
          await deleteRouteApi(`/transport/routes/${r.id}`, { method: 'DELETE' });
          Alert.alert('Deleted', 'Route deleted.');
          onRefresh();
        } catch (e: any) {
          Alert.alert('Cannot Delete', e?.message || 'Route has active enrolled students.');
        }
      },
    });
  };

  const handleEnroll = async () => {
    if (!enrollRoute) return;
    try {
      await enrollApi('/transport/enroll', {
        method: 'POST',
        body: JSON.stringify({ routeId: enrollRoute.id, pickup_stop: selectedStop || enrollRoute.stops?.[0]?.name }),
      });
      setShowEnrollModal(false);
      Alert.alert('Enrolled', `You have been allocated a seat on "${enrollRoute.route_name}".`);
      onRefresh();
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not enroll in route.');
    }
  };

  const handleDeEnroll = async () => {
    if (!myRoute) return;
    confirmDestructive({
      title: 'Cancel Bus Pass',
      message: 'Are you sure you want to relinquish your transport pass?',
      confirmLabel: 'Cancel Pass',
      cancelLabel: 'Keep Pass',
      onConfirm: async () => {
        try {
          await deEnrollApi(`/transport/deenroll/${myRoute.route_id}`, { method: 'POST' });
          Alert.alert('De-enrolled', 'Transport pass canceled.');
          onRefresh();
        } catch (e: any) {
          Alert.alert('Error', e?.message || 'Could not cancel pass.');
        }
      },
    });
  };

  const handleBroadcastDelay = async () => {
    if (!broadcastRouteId) return;
    try {
      await broadcastApi(`/transport/routes/${broadcastRouteId}/broadcast`, {
        method: 'POST',
        body: JSON.stringify({
          delayMinutes: broadcastDelay,
          message: broadcastMsg.trim() || undefined,
        }),
      });
      setShowBroadcastModal(false);
      setBroadcastMsg('');
      Alert.alert('Broadcast Dispatched', 'All enrolled students and parents have received the delay alert.');
      onRefresh();
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not dispatch broadcast.');
    }
  };

  return (
    <ErrorBoundary>
      <SafeAreaView edges={['top']} style={styles.safeArea}>
        {/* HEADER */}
        <PageHeader
          title={
            isAdmin ? 'Transport & Fleet Command' : isParent ? 'Ward Bus Safety Tracker' : 'Transit & Bus Pass Hub'
          }
          subtitle={
            isAdmin
              ? 'Fleet routes, live telemetry, delays & student manifests'
              : isParent
              ? 'Live bus GPS tracking, driver contacts & pickup timings'
              : 'Digital pass, real-time stop ETA & campus bus schedule'
          }
          backgroundColor={theme.colors.surfaceSecondary}
          style={{ borderBottomWidth: 1, borderBottomColor: theme.colors.border }}
          testID="back-btn"
          rightAction={
            isAdmin ? (
              <Pressable
                testID="admin-add-route-btn"
                onPress={handleOpenAddRoute}
                style={styles.headerActionBtn}
               accessibilityLabel="Add Route" accessibilityRole="button">
                <Plus size={18} color={theme.colors.white} />
                <Text style={styles.headerActionText}>Add Route</Text>
              </Pressable>
            ) : null
          }
        />

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.brandPrimary} />}
        >
          {/* 1. ADMIN HERO KPI RADAR */}
          {isAdmin && (
            <AdminHero {...{
                routesSafe, stats,
            }} />
          )}

          {/* 2. STUDENT / PARENT DIGITAL BUS PASS HERO CARD */}
          {!isAdmin && (
            <StudentHero {...{
                isParent, myRoute,
            }} />
          )}

          {/* 3. SEGMENTED TABS */}
          <SegmentedTabs {...{
              isAdmin, isParent, routes, setTab, tab,
          }} />

          {/* ════════════════════════════════════════════════════════════
              TAB: ROUTES & FLEETS (ALL ROLES)
             ════════════════════════════════════════════════════════════ */}
          {tab === 'routes' && (
            <RoutesTab {...{
                filteredRoutes, handleDeleteRoute, handleOpenEditRoute, isAdmin, myRoute,
                refreshRoutes, routes, routesError, routesLoading, search,
                setBroadcastDelay, setBroadcastMsg, setBroadcastRouteId, setEnrollRoute, setSearch,
                setSelectedStop, setShowBroadcastModal, setShowEnrollModal,
            }} />
          )}

          {/* ════════════════════════════════════════════════════════════
              TAB: LIVE TELEMETRY / TRACKER
             ════════════════════════════════════════════════════════════ */}
          {(tab === 'telemetry' || tab === 'tracker') && (
            <TelemetryTab {...{
                liveFleet, myRoute, routesSafe,
            }} />
          )}

          {/* ════════════════════════════════════════════════════════════
              TAB: PASSENGER MANIFEST (ADMIN)
             ════════════════════════════════════════════════════════════ */}
          {tab === 'manifest' && isAdmin && (
            <ManifestTab {...{
                passError, passLoading, passengers, passengersSafe, refreshPassengers,
                routesSafe, selectedRouteId, setSelectedRouteId,
            }} />
          )}

          {/* ════════════════════════════════════════════════════════════
              TAB: MY BUS (STUDENT / PARENT)
             ════════════════════════════════════════════════════════════ */}
          {tab === 'mybus' && (
            <MyBusTab {...{
                deEnrolling, handleDeEnroll, isParent, myRoute, tab,
            }} />
          )}
        </ScrollView>

        {/* ════════════════════════════════════════════════════════════
            ADMIN: ADD / EDIT ROUTE MODAL
           ════════════════════════════════════════════════════════════ */}
        <RouteModal {...{
            editRouteId, formCapacity, formDriverName, formDriverPhone, formEveningTime,
            formMorningTime, formRouteName, formStopsText, formVehicleNo, handleSaveRoute,
            savingRoute, setFormCapacity, setFormDriverName, setFormDriverPhone, setFormEveningTime,
            setFormMorningTime, setFormRouteName, setFormStopsText, setFormVehicleNo, setShowRouteModal,
            showRouteModal,
        }} />

        {/* ════════════════════════════════════════════════════════════
            STUDENT: ENROLL IN ROUTE MODAL
           ════════════════════════════════════════════════════════════ */}
        <EnrollModal {...{
            enrollRoute, enrolling, handleEnroll, selectedStop, setSelectedStop,
            setShowEnrollModal, showEnrollModal,
        }} />

        {/* ════════════════════════════════════════════════════════════
            ADMIN: BROADCAST DELAY ALERT MODAL
           ════════════════════════════════════════════════════════════ */}
        <BroadcastModal {...{
            broadcastDelay, broadcastMsg, broadcasting, handleBroadcastDelay, setBroadcastDelay,
            setBroadcastMsg, setShowBroadcastModal, showBroadcastModal,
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
    backgroundColor: theme.colors.emerald700,
    paddingHorizontal: theme.screen.pad(12),
    paddingVertical: 7,
    borderRadius: theme.radius.pill,
  },
  headerActionText: { color: theme.colors.white, fontSize: 12, fontWeight: '700' },
  scrollContent: { padding: theme.screen.pad(theme.spacing.lg), paddingBottom: 48 }
});

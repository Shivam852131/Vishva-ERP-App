import sharedStyles from './sharedStyles';
import React, { useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { MapPin, Calendar, Plus, Radio, Wifi, Navigation } from 'lucide-react-native';
import { theme } from '@/src/theme';
import type { Classroom } from '@/src/types';
import { AsyncView } from '@/src/ui';

export default function ClassroomsTab({ classrooms, loading, error, onRetry, onAdd }: any) {
  const list = useMemo(() => (Array.isArray(classrooms) ? classrooms : []), [classrooms]);

  return (
    <View style={sharedStyles.section}>
      <View style={sharedStyles.sectionHeaderRow}>
        <View>
          <Text style={sharedStyles.sectionTitle}>Smart Classrooms ({list.length})</Text>
          <Text style={sharedStyles.sectionSub}>Geofence radius, Bluetooth beacons & WiFi</Text>
        </View>
        <TouchableOpacity style={sharedStyles.addBtn} onPress={onAdd} accessibilityLabel="Add Room" accessibilityRole="button">
          <Plus size={16} color={theme.colors.white} />
          <Text style={sharedStyles.addBtnText}>Add Room</Text>
        </TouchableOpacity>
      </View>

      <AsyncView
        loading={loading && !classrooms}
        error={error}
        onRetry={onRetry}
        empty={!loading && !error && list.length === 0}
        emptyNode={
          <View style={sharedStyles.emptyCard}>
            <MapPin size={32} color={theme.colors.muted} />
            <Text style={sharedStyles.emptyText}>No classrooms registered</Text>
            <Text style={sharedStyles.emptySubtext}>Add smart classrooms with geofencing coordinates to enable auto attendance.</Text>
          </View>
        }
      >
        {list.map((room: Classroom) => (
          <View key={room.id} style={styles.roomCard}>
            <View style={styles.roomHeader}>
              <View style={styles.roomIcon}>
                <MapPin size={18} color={theme.colors.brandPrimary} />
              </View>
              <View style={styles.roomInfo}>
                <Text style={styles.roomName}>{room.name}</Text>
                <Text style={styles.roomSub}>
                  {room.building}, Floor {room.floor} • Capacity: {room.capacity} students
                </Text>
              </View>
            </View>

            <View style={styles.roomTags}>
              <View style={styles.tag}>
                <Navigation size={12} color={theme.colors.brandPrimary} />
                <Text style={styles.tagText}>GPS ({room.radius_m || 30}m)</Text>
              </View>
              <View style={styles.tag}>
                <Radio size={12} color={theme.colors.brandPrimary} />
                <Text style={styles.tagText}>{room.beacon_count || 0} Beacons</Text>
              </View>
              <View style={styles.tag}>
                <Wifi size={12} color={theme.colors.brandPrimary} />
                <Text style={styles.tagText}>{room.wifi_count || 0} WiFi APs</Text>
              </View>
              <View style={styles.tag}>
                <Calendar size={12} color={theme.colors.brandPrimary} />
                <Text style={styles.tagText}>{room.schedule_count || 0} Scheduled</Text>
              </View>
            </View>

            <View style={styles.roomCoordsRow}>
              <Text style={styles.roomCoords}>
                📍 Coordinates: {room.lat ? Number(room.lat).toFixed(4) : '0.0000'}, {room.lng ? Number(room.lng).toFixed(4) : '0.0000'}
              </Text>
            </View>
          </View>
        ))}
      </AsyncView>
    </View>
  );
}

const styles = StyleSheet.create({
  roomCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.md),
    marginBottom: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  roomHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  roomIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(99, 102, 241, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roomInfo: {
    flex: 1,
  },
  roomName: {
    fontSize: 15,
    fontWeight: '800',
    color: theme.colors.text,
  },
  roomSub: {
    fontSize: 12,
    color: theme.colors.muted,
    marginTop: 2,
  },
  roomTags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.colors.surfaceTertiary,
    paddingHorizontal: theme.screen.pad(8),
    paddingVertical: 4,
    borderRadius: 6,
  },
  tagText: {
    fontSize: 11,
    color: theme.colors.text,
    fontWeight: '600',
  },
  roomCoordsRow: {
    marginTop: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: theme.colors.slate200,
  },
  roomCoords: {
    fontSize: 11,
    color: theme.colors.muted,
  }
});

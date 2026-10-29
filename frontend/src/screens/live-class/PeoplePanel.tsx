import { timeOf } from './helpers';
import sharedStyles from './sharedStyles';
import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { Hand, Users } from 'lucide-react-native';
import type { LiveParticipant } from '@/src/types';
import { theme } from '@/src/theme';
import { EmptyState } from '@/src/ui';
import { subscribeRealtime } from '@/src/realtime/socket';

export default function PeoplePanel({ participants }: { participants: LiveParticipant[] }) {
  const [people, setPeople] = useState<LiveParticipant[]>(participants);

  useEffect(() => {
    const offJoin = subscribeRealtime<LiveParticipant>('live:participant-joined', incoming => {
      setPeople(prev => {
        const existing = prev.findIndex(p => p.student_id === incoming.student_id);
        if (existing >= 0) {
          const next = [...prev];
          next[existing] = incoming;
          return next;
        }
        return [...prev, incoming];
      });
    });
    const offLeave = subscribeRealtime<{ student_id: string }>('live:participant-left', payload => {
      setPeople(prev => prev.map(p => (p.student_id === payload.student_id ? { ...p, active: false } : p)));
    });
    const offHand = subscribeRealtime<{ student_id: string; raised: boolean }>('live:hand', payload => {
      setPeople(prev => prev.map(p => (p.student_id === payload.student_id ? { ...p, hand_raised: payload.raised } : p)));
    });
    return () => { offJoin(); offLeave(); offHand(); };
  }, []);

  const active = people.filter(p => p.active);
  const inactive = people.filter(p => !p.active);

  return (
    <View style={sharedStyles.panelWrap}>
      <ScrollView
        contentContainerStyle={sharedStyles.panelScrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.peopleHeader}>
          <Text style={styles.peopleSectionTitle}>In class ({active.length})</Text>
        </View>
        {active.length === 0 ? (
          <EmptyState
            title="Nobody here yet"
            sub="Participants appear as they join."
            icon={<Users size={40} color={theme.colors.muted} />}
          />
        ) : (
          active.map(person => (
            <View key={person.student_id} style={styles.personRow}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{person.student_name?.charAt(0)?.toUpperCase() || '?'}</Text>
              </View>
              <View style={styles.personInfo}>
                <Text style={styles.personName}>{person.student_name}</Text>
                <Text style={styles.personMeta}>Joined {timeOf(person.joined_at)}</Text>
              </View>
              {person.hand_raised && (
                <View style={styles.handBadge}>
                  <Hand size={14} color={theme.colors.warning} />
                </View>
              )}
            </View>
          ))
        )}

        {inactive.length > 0 && (
          <>
            <View style={styles.peopleHeader}>
              <Text style={[styles.peopleSectionTitle, { marginTop: theme.spacing.lg }]}>Left ({inactive.length})</Text>
            </View>
            {inactive.map(person => (
              <View key={person.student_id} style={[styles.personRow, styles.personRowInactive]}>
                <View style={[styles.avatar, styles.avatarInactive]}>
                  <Text style={[styles.avatarText, { color: theme.colors.muted }]}>{person.student_name?.charAt(0)?.toUpperCase() || '?'}</Text>
                </View>
                <View style={styles.personInfo}>
                  <Text style={styles.personName}>{person.student_name}</Text>
                  <Text style={styles.personMeta}>Left {person.left_at ? timeOf(person.left_at) : ''}</Text>
                </View>
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  peopleHeader: { paddingBottom: theme.spacing.sm },
  peopleSectionTitle: { fontSize: 12, fontWeight: '800', color: theme.colors.onSurface, textTransform: 'uppercase', letterSpacing: 0.5 },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md, paddingVertical: theme.spacing.sm, backgroundColor: theme.colors.surfaceSecondary, borderRadius: theme.radius.sm, paddingHorizontal: theme.screen.pad(theme.spacing.md), borderWidth: 1, borderColor: theme.colors.border },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: theme.colors.brandTertiary, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 13, fontWeight: '800', color: theme.colors.brandPrimary },
  personInfo: { flex: 1 },
  personName: { fontSize: 13, fontWeight: '700', color: theme.colors.onSurface },
  personMeta: { fontSize: 11, color: theme.colors.muted, marginTop: 1 },
  handBadge: { width: 28, height: 28, borderRadius: 14, backgroundColor: theme.colors.amber100, alignItems: 'center', justifyContent: 'center' },
  personRowInactive: { opacity: 0.55, backgroundColor: theme.colors.surfaceTertiary },
  avatarInactive: { backgroundColor: theme.colors.surfaceTertiary }
});

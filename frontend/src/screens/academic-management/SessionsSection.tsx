import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, ScrollView, Pressable, RefreshControl } from 'react-native';
import { Calendar, Pencil, CheckCircle } from 'lucide-react-native';
import { theme } from '@/src/theme';
import { EmptyState, BadgePill, Card } from '@/src/ui';

export default function SessionsSection({
  makeCurrent, onRefresh, openSession, refreshing, sessions,
}: any) {
  return (
            <ScrollView
              contentContainerStyle={sharedStyles.list}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.brandPrimary} />}
            >
              {sessions.length === 0 && (
                <EmptyState
                  title="No academic sessions yet"
                  sub="Create 2025-2026 to start organising sessions"
                  actionLabel="Add session"
                  onAction={() => openSession(null)}
                />
              )}
              {sessions.map((s: any) => (
                <Card key={s.id} style={sharedStyles.rowCard}>
                  <View style={sharedStyles.rowMain}>
                    <View style={[sharedStyles.iconBox, { backgroundColor: theme.colors.brandTertiary }]}>
                      <Calendar size={18} color={theme.colors.brandPrimary} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={sharedStyles.rowTitle} numberOfLines={1}>{s.name}</Text>
                      <Text style={sharedStyles.meta} numberOfLines={1}>
                        {s.start_date || s.end_date ? `${s.start_date || '—'} → ${s.end_date || '—'}` : 'No dates set'}
                      </Text>
                    </View>
                    <View style={styles.pillRow}>
                      {s.is_current && <BadgePill label="Current" variant="success" size="sm" />}
                      {!s.active && <BadgePill label="Inactive" variant="neutral" size="sm" />}
                    </View>
                  </View>
                  <View style={sharedStyles.rowActions}>
                    {!s.is_current && (
                      <Pressable testID={`session-current-${s.name}`} onPress={() => makeCurrent(s)} style={sharedStyles.miniBtn} accessibilityLabel="Make current" accessibilityRole="button">
                        <CheckCircle size={13} color={theme.colors.brand} />
                        <Text style={sharedStyles.miniTxt}>Make current</Text>
                      </Pressable>
                    )}
                    <Pressable testID={`session-edit-${s.name}`} onPress={() => openSession(s)} style={sharedStyles.miniBtn} accessibilityLabel="Edit" accessibilityRole="button">
                      <Pencil size={13} color={theme.colors.muted} />
                      <Text style={[sharedStyles.miniTxt, { color: theme.colors.muted }]}>Edit</Text>
                    </Pressable>
                  </View>
                </Card>
              ))}
            </ScrollView>
  );
}

const styles = StyleSheet.create({
  pillRow: { flexDirection: 'row', gap: 6, flexShrink: 0 }
});

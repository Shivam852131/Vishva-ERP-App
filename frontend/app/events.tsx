import React from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Calendar, MapPin } from 'lucide-react-native';
import { useFetch } from '@/src/hooks/useFetch';
import type { Event } from '@/src/types';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import { theme } from '@/src/theme';
import { Card, AsyncView, PageHeader } from '@/src/ui';

export default function Events() {
  const { data: items, loading, error, refresh } = useFetch<Event[]>('/events');
  const itemsSafe = items || [];

  return (
    <ErrorBoundary>
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
        <PageHeader
          title="Events"
          subtitle={`${itemsSafe.length} upcoming events`}
          tone="dark"
          gradient={[theme.colors.brand, theme.colors.brandPrimary]}
          testID="back-btn"
        />

        <ScrollView
          contentContainerStyle={{ padding: theme.screen.pad(theme.spacing.lg), gap: 10, paddingBottom: 100 }}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={theme.colors.brandPrimary} />}
        >
          <AsyncView
            loading={loading && !items}
            error={error}
            onRetry={refresh}
            empty={!loading && itemsSafe.length === 0}
            emptyTitle="No events"
            emptySub="Check back later for campus events"
          >
            {itemsSafe.map((e, i) => (
              <Card key={e.id || i} style={{ marginBottom: 4 }}>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <View style={styles.dateBadge}>
                    <Text style={styles.dateDay}>{new Date(e.date).toLocaleDateString('en-US', { day: 'numeric' })}</Text>
                    <Text style={styles.dateMonth}>{new Date(e.date).toLocaleDateString('en-US', { month: 'short' })}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.eventTitle}>{e.title}</Text>
                    <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 6 }}>
                      <MapPin size={12} color={theme.colors.muted} />
                      <Text style={styles.eventVenue} numberOfLines={1}>{e.venue}</Text>
                    </View>
                    <Text style={styles.eventDesc}>{e.description}</Text>
                  </View>
                </View>
              </Card>
            ))}
          </AsyncView>
        </ScrollView>
      </SafeAreaView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  dateBadge: { width: 56, height: 56, borderRadius: 14, backgroundColor: theme.colors.brandTertiary, alignItems: 'center', justifyContent: 'center' },
  dateDay: { fontSize: 20, fontWeight: '800', color: theme.colors.brand },
  dateMonth: { fontSize: 10, fontWeight: '700', color: theme.colors.brand, marginTop: -2 },
  eventTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.onSurface },
  eventVenue: { fontSize: 12, color: theme.colors.muted, fontWeight: '500' },
  eventDesc: { fontSize: 13, color: theme.colors.onSurfaceTertiary, marginTop: 8, lineHeight: 19 },
});

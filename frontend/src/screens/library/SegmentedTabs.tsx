import { View, Text, StyleSheet, Pressable } from 'react-native';
import { theme } from '@/src/theme';

export default function SegmentedTabs({
  activeMyIssues, isAdmin, isParent, overdueAllIssues, setTab, tab,
}: any) {
  return (
          <View style={styles.tabBar}>
            {isAdmin ? (
              <>
                <Pressable
                  testID="tab-catalog"
                  onPress={() => setTab('catalog')}
                  style={[styles.tabItem, tab === 'catalog' && styles.tabItemActive]}
                 accessibilityLabel="Catalog" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'catalog' && styles.tabItemTextActive]}>Catalog</Text>
                </Pressable>
                <Pressable
                  testID="tab-circulation"
                  onPress={() => setTab('circulation')}
                  style={[styles.tabItem, tab === 'circulation' && styles.tabItemActive]}
                 accessibilityLabel="Circulation Desk" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'circulation' && styles.tabItemTextActive]}>Circulation Desk</Text>
                </Pressable>
                <Pressable
                  testID="tab-overdue"
                  onPress={() => setTab('overdue')}
                  style={[styles.tabItem, tab === 'overdue' && styles.tabItemActive]}
                 accessibilityLabel="Overdue (" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'overdue' && styles.tabItemTextActive]}>
                    Overdue ({overdueAllIssues.length})
                  </Text>
                </Pressable>
                <Pressable
                  testID="tab-history"
                  onPress={() => setTab('history')}
                  style={[styles.tabItem, tab === 'history' && styles.tabItemActive]}
                 accessibilityLabel="History" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'history' && styles.tabItemTextActive]}>History</Text>
                </Pressable>
              </>
            ) : isParent ? (
              <>
                <Pressable
                  testID="tab-mybooks"
                  onPress={() => setTab('mybooks')}
                  style={[styles.tabItem, tab === 'mybooks' && styles.tabItemActive]}
                 accessibilityLabel="Active Loans (" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'mybooks' && styles.tabItemTextActive]}>Active Loans ({activeMyIssues.length})</Text>
                </Pressable>
                <Pressable
                  testID="tab-history"
                  onPress={() => setTab('history')}
                  style={[styles.tabItem, tab === 'history' && styles.tabItemActive]}
                 accessibilityLabel="Reading History" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'history' && styles.tabItemTextActive]}>Reading History</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Pressable
                  testID="tab-catalog"
                  onPress={() => setTab('catalog')}
                  style={[styles.tabItem, tab === 'catalog' && styles.tabItemActive]}
                 accessibilityLabel="Book Catalog" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'catalog' && styles.tabItemTextActive]}>Book Catalog</Text>
                </Pressable>
                <Pressable
                  testID="tab-mybooks"
                  onPress={() => setTab('mybooks')}
                  style={[styles.tabItem, tab === 'mybooks' && styles.tabItemActive]}
                 accessibilityLabel="My Books (" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'mybooks' && styles.tabItemTextActive]}>
                    My Books ({activeMyIssues.length})
                  </Text>
                </Pressable>
                <Pressable
                  testID="tab-history"
                  onPress={() => setTab('history')}
                  style={[styles.tabItem, tab === 'history' && styles.tabItemActive]}
                 accessibilityLabel="History" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'history' && styles.tabItemTextActive]}>History</Text>
                </Pressable>
              </>
            )}
          </View>
  );
}

const styles = StyleSheet.create({
  tabBar: { flexDirection: 'row', backgroundColor: theme.colors.surfaceTertiary, borderRadius: theme.radius.pill, padding: theme.screen.pad(4), marginBottom: 16 },
  tabItem: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: theme.radius.pill },
  tabItemActive: { backgroundColor: theme.colors.surfaceSecondary, ...theme.shadow.xs },
  tabItemText: { fontSize: 12, fontWeight: '600', color: theme.colors.muted },
  tabItemTextActive: { fontWeight: '800', color: theme.colors.brandPrimary }
});

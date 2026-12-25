import { View, Text, StyleSheet, Pressable } from 'react-native';
import { theme } from '@/src/theme';
import { Bus } from 'lucide-react-native';

export default function SegmentedTabs({
  isAdmin, isParent, routes, setTab, tab,
}: any) {
  return (
          <View style={styles.tabBar}>
            {isAdmin ? (
              <>
                <Pressable onPress={() => setTab('routes')} style={[styles.tabItem, tab === 'routes' && styles.tabItemActive]} accessibilityLabel="Fleet Routes" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'routes' && styles.tabItemTextActive]}>Fleet Routes</Text>
                </Pressable>
                <Pressable onPress={() => setTab('telemetry')} style={[styles.tabItem, tab === 'telemetry' && styles.tabItemActive]} accessibilityLabel="Live Telemetry" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'telemetry' && styles.tabItemTextActive]}>Live Telemetry</Text>
                </Pressable>
                <Pressable onPress={() => setTab('manifest')} style={[styles.tabItem, tab === 'manifest' && styles.tabItemActive]} accessibilityLabel="Passenger Manifest" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'manifest' && styles.tabItemTextActive]}>Passenger Manifest</Text>
                </Pressable>
              </>
            ) : isParent ? (
              <>
                <Pressable onPress={() => setTab('mybus')} style={[styles.tabItem, tab === 'mybus' && styles.tabItemActive]} accessibilityLabel="Ward Transit" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'mybus' && styles.tabItemTextActive]}>Ward Transit</Text>
                </Pressable>
                <Pressable onPress={() => setTab('tracker')} style={[styles.tabItem, tab === 'tracker' && styles.tabItemActive]} accessibilityLabel="Live Bus GPS" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'tracker' && styles.tabItemTextActive]}>Live Bus GPS</Text>
                </Pressable>
                <Pressable onPress={() => setTab('routes')} style={[styles.tabItem, tab === 'routes' && styles.tabItemActive]} accessibilityLabel="All Routes" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'routes' && styles.tabItemTextActive]}>All Routes</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Pressable onPress={() => setTab('mybus')} style={[styles.tabItem, tab === 'mybus' && styles.tabItemActive]} accessibilityLabel="My Bus Pass" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'mybus' && styles.tabItemActive]}>My Bus Pass</Text>
                </Pressable>
                <Pressable onPress={() => setTab('tracker')} style={[styles.tabItem, tab === 'tracker' && styles.tabItemActive]} accessibilityLabel="Live Tracker" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'tracker' && styles.tabItemTextActive]}>Live Tracker</Text>
                </Pressable>
                <Pressable onPress={() => setTab('routes')} style={[styles.tabItem, tab === 'routes' && styles.tabItemActive]} accessibilityLabel="Route Network" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'routes' && styles.tabItemTextActive]}>Route Network</Text>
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
  tabItemText: { fontSize: 11, fontWeight: '600', color: theme.colors.muted },
  tabItemTextActive: { fontWeight: '800', color: theme.colors.emerald700 }
});

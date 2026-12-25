import { View, Text, StyleSheet, Pressable } from 'react-native';
import { theme } from '@/src/theme';

export default function SegmentedTabs({
  allocations, hostels, isAdmin, isParent, pendingGatePasses, setTab,
  tab,
}: any) {
  return (
          <View style={styles.tabBar}>
            {isAdmin ? (
              <>
                <Pressable testID="tab-hostels" onPress={() => setTab('hostels')} style={[styles.tabItem, tab === 'hostels' && styles.tabItemActive]} accessibilityLabel="Hostels" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'hostels' && styles.tabItemTextActive]}>Hostels</Text>
                </Pressable>
                <Pressable testID="tab-allocations" onPress={() => setTab('allocations')} style={[styles.tabItem, tab === 'allocations' && styles.tabItemActive]} accessibilityLabel="Allocations" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'allocations' && styles.tabItemTextActive]}>Allocations</Text>
                </Pressable>
                <Pressable testID="tab-gatepasses" onPress={() => setTab('gatepasses')} style={[styles.tabItem, tab === 'gatepasses' && styles.tabItemActive]} accessibilityLabel="Gate Passes (" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'gatepasses' && styles.tabItemTextActive]}>
                    Gate Passes ({pendingGatePasses.length})
                  </Text>
                </Pressable>
                <Pressable testID="tab-maintenance" onPress={() => setTab('maintenance')} style={[styles.tabItem, tab === 'maintenance' && styles.tabItemActive]} accessibilityLabel="Repairs" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'maintenance' && styles.tabItemTextActive]}>Repairs</Text>
                </Pressable>
                <Pressable testID="tab-mess" onPress={() => setTab('mess')} style={[styles.tabItem, tab === 'mess' && styles.tabItemActive]} accessibilityLabel="Mess Menu" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'mess' && styles.tabItemTextActive]}>Mess Menu</Text>
                </Pressable>
              </>
            ) : isParent ? (
              <>
                <Pressable testID="tab-myroom" onPress={() => setTab('myroom')} style={[styles.tabItem, tab === 'myroom' && styles.tabItemActive]} accessibilityLabel="Residence Info" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'myroom' && styles.tabItemTextActive]}>Residence Info</Text>
                </Pressable>
                <Pressable testID="tab-gatepass" onPress={() => setTab('gatepass')} style={[styles.tabItem, tab === 'gatepass' && styles.tabItemActive]} accessibilityLabel="Ward Gate Passes" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'gatepass' && styles.tabItemTextActive]}>Ward Gate Passes</Text>
                </Pressable>
                <Pressable testID="tab-mess" onPress={() => setTab('mess')} style={[styles.tabItem, tab === 'mess' && styles.tabItemActive]} accessibilityLabel="Mess Menu" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'mess' && styles.tabItemTextActive]}>Mess Menu</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Pressable testID="tab-myroom" onPress={() => setTab('myroom')} style={[styles.tabItem, tab === 'myroom' && styles.tabItemActive]} accessibilityLabel="My Room" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'myroom' && styles.tabItemTextActive]}>My Room</Text>
                </Pressable>
                <Pressable testID="tab-gatepass" onPress={() => setTab('gatepass')} style={[styles.tabItem, tab === 'gatepass' && styles.tabItemActive]} accessibilityLabel="Gate Pass" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'gatepass' && styles.tabItemTextActive]}>Gate Pass</Text>
                </Pressable>
                <Pressable testID="tab-complaints" onPress={() => setTab('complaints')} style={[styles.tabItem, tab === 'complaints' && styles.tabItemActive]} accessibilityLabel="Maintenance" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'complaints' && styles.tabItemTextActive]}>Maintenance</Text>
                </Pressable>
                <Pressable testID="tab-mess" onPress={() => setTab('mess')} style={[styles.tabItem, tab === 'mess' && styles.tabItemActive]} accessibilityLabel="Mess Menu" accessibilityRole="button">
                  <Text style={[styles.tabItemText, tab === 'mess' && styles.tabItemTextActive]}>Mess Menu</Text>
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
  tabItemTextActive: { fontWeight: '800', color: theme.colors.teal600 }
});

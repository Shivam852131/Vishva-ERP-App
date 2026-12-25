import { MESS_MENU } from './constants';
import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet } from 'react-native';
import { theme } from '@/src/theme';

export default function MessTab({ menu }: { menu?: Record<string, { label?: string; time?: string; items?: string[]; icon?: string }> }) {
  const activeMenu = menu && typeof menu === 'object' && Object.keys(menu).length > 0 ? { ...MESS_MENU, ...menu } : MESS_MENU;
  return (
            <View>
              <View style={sharedStyles.sectionHeader}>
                <Text style={sharedStyles.sectionHeaderTitle}>Today's Dining & Mess Schedule</Text>
                <Text style={sharedStyles.sectionHeaderSub}>Nutrition standards certified by campus food committee</Text>
              </View>

              <View style={styles.messGrid}>
                {Object.entries(activeMenu).map(([key, item]: any) => (
                  <View key={key} style={styles.messCard}>
                    <View style={styles.messCardHeader}>
                      <Text style={styles.messIcon}>{item.icon}</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.messMealLabel}>{item.label}</Text>
                        <Text style={styles.messMealTime}>{item.time}</Text>
                      </View>
                    </View>
                    <View style={styles.messDivider} />
                    <View style={styles.messItemList}>
                      {(Array.isArray(item?.items) ? item.items : []).map((dish: any, i: any) => (
                        <View key={i} style={styles.messItemRow}>
                          <Text style={styles.messItemBullet}>•</Text>
                          <Text style={styles.messItemName}>{dish}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ))}
              </View>
            </View>
  );
}

const styles = StyleSheet.create({
  messGrid: { gap: 12 },
  messCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.lg),
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadow.xs,
  },
  messCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  messIcon: { fontSize: 24 },
  messMealLabel: { fontSize: 14, fontWeight: '800', color: theme.colors.onSurface },
  messMealTime: { fontSize: 11, color: theme.colors.muted, marginTop: 1 },
  messDivider: { height: 1, backgroundColor: theme.colors.border, marginVertical: 10 },
  messItemList: { gap: 4 },
  messItemRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  messItemBullet: { color: theme.colors.teal600, fontSize: 12, fontWeight: '800' },
  messItemName: { fontSize: 12, color: theme.colors.onSurface, flex: 1 }
});

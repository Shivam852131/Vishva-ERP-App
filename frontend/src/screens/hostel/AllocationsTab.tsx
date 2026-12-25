import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { theme } from '@/src/theme';
import { Bed, DoorOpen, Plus } from 'lucide-react-native';
import { AsyncView } from '@/src/ui';

export default function AllocationsTab({
  allocations, allocsError, allocsLoading, allocsSafe, handleDeallocate, hostels,
  hostelsSafe, refreshAllocs, setAssignHostelId, setAssignRoom, setAssignStudentQuery, setShowAssignModal,
}: any) {
  return (
            <View>
              <View style={sharedStyles.circulationHeaderBar}>
                <View>
                  <Text style={sharedStyles.sectionHeaderTitle}>Resident Student Allocations</Text>
                  <Text style={sharedStyles.sectionHeaderSub}>
                    {allocsSafe.filter((a: any) => a.active).length} students actively staying in campus hostels
                  </Text>
                </View>
                <Pressable
                  testID="assign-bed-modal-trigger"
                  onPress={() => {
                    setAssignHostelId(hostelsSafe[0]?.id || '');
                    setAssignStudentQuery('');
                    setAssignRoom('');
                    setShowAssignModal(true);
                  }}
                  style={sharedStyles.adminIssueBtnSmall}
                 accessibilityLabel="Assign Bed" accessibilityRole="button">
                  <Plus size={14} color={theme.colors.white} />
                  <Text style={sharedStyles.adminIssueBtnTextSmall}>Assign Bed</Text>
                </Pressable>
              </View>

              <AsyncView
                loading={allocsLoading && !allocations}
                error={allocsError}
                onRetry={refreshAllocs}
                empty={!allocsLoading && !allocsError && allocsSafe.length === 0}
                emptyTitle="No Active Allocations"
                emptySub="Assign students to rooms using the Assign Bed button."
                emptyIcon={<Bed size={48} color={theme.colors.muted} />}
              >
                <View style={sharedStyles.cardList}>
                  {allocsSafe.map((alloc: any) => (
                    <View key={alloc.id} style={styles.allocCard}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.allocStudentName}>{alloc.student_name}</Text>
                        <Text style={styles.allocMeta}>
                          {alloc.hostel_name} • Room {alloc.room_number} • Roll: {alloc.student_id}
                        </Text>
                        <Text style={styles.allocDate}>Allocated: {alloc.allocated_at || 'Current Term'}</Text>
                      </View>

                      <Pressable
                        onPress={() => handleDeallocate(alloc)}
                        style={styles.vacateBtn}
                       accessibilityLabel="Vacate" accessibilityRole="button">
                        <DoorOpen size={14} color={theme.colors.red600} />
                        <Text style={styles.vacateBtnText}>Vacate</Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              </AsyncView>
            </View>
  );
}

const styles = StyleSheet.create({
  allocCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.lg),
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadow.xs,
  },
  allocStudentName: { fontSize: 14, fontWeight: '800', color: theme.colors.onSurface },
  allocMeta: { fontSize: 11, color: theme.colors.muted, marginTop: 2 },
  allocDate: { fontSize: 10, color: theme.colors.muted, marginTop: 2 },
  vacateBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: theme.colors.red50, paddingHorizontal: theme.screen.pad(10), paddingVertical: 6, borderRadius: theme.radius.sm },
  vacateBtnText: { color: theme.colors.red600, fontSize: 11, fontWeight: '700' }
});

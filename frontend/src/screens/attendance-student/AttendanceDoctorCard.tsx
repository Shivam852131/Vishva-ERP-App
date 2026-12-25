import { View, Text, StyleSheet } from 'react-native';
import { CheckCircle2, Sparkles, AlertCircle } from 'lucide-react-native';
import type { AttendanceByCourse } from '@/src/types';
import { theme } from '@/src/theme';

export default function AttendanceDoctorCard({ byCourse }: { byCourse: AttendanceByCourse[] }) {
  const atRisk = (byCourse || []).filter(c => c.percentage < 75);

  return (
    <View style={styles.doctorCard}>
      <View style={styles.doctorHeader}>
        <View style={styles.doctorIconBox}>
          <Sparkles size={16} color={theme.colors.white} />
        </View>
        <View style={{ flex: 1, marginLeft: 10 }}>
          <Text style={styles.doctorTitle}>Attendance Doctor (AI Forecaster)</Text>
          <Text style={styles.doctorSub}>Real-time semester examination eligibility targets</Text>
        </View>
      </View>

      {atRisk.length > 0 ? (
        <View style={styles.doctorAlertList}>
          {atRisk.map(c => {
            const needed = Math.max(1, Math.ceil((0.75 * c.total - c.present) / 0.25));
            return (
              <View key={c.course_id} style={styles.doctorAlertItem}>
                <AlertCircle size={14} color={theme.colors.error} />
                <Text style={styles.doctorAlertText}>
                  <Text style={{ fontWeight: '800', color: theme.colors.onSurface }}>{c.course_name}:</Text> Attend next{' '}
                  <Text style={{ fontWeight: '800', color: theme.colors.error }}>{needed} consecutive class{needed === 1 ? '' : 'es'}</Text> to reach 75%.
                </Text>
              </View>
            );
          })}
        </View>
      ) : (
        <View style={styles.doctorSafeBox}>
          <CheckCircle2 size={16} color={theme.colors.success} />
          <Text style={styles.doctorSafeText}>
            All subjects are in good standing (≥75%). You are fully eligible for semester examinations!
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  doctorCard: { backgroundColor: theme.colors.surfaceSecondary, borderRadius: theme.radius.lg, padding: theme.screen.pad(theme.spacing.lg), marginBottom: 16, borderWidth: 1, borderColor: theme.colors.border, ...theme.shadow.sm },
  doctorHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  doctorIconBox: { width: 32, height: 32, borderRadius: 16, backgroundColor: theme.colors.brandPrimary, alignItems: 'center', justifyContent: 'center' },
  doctorTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.onSurface },
  doctorSub: { fontSize: 11, color: theme.colors.muted, marginTop: 1 },
  doctorAlertList: { gap: 6 },
  doctorAlertItem: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: theme.colors.red50, paddingHorizontal: theme.screen.pad(10), paddingVertical: 7, borderRadius: theme.radius.sm },
  doctorAlertText: { fontSize: 12, color: theme.colors.red800, flex: 1 },
  doctorSafeBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.colors.emerald50, paddingHorizontal: theme.screen.pad(12), paddingVertical: 8, borderRadius: theme.radius.sm },
  doctorSafeText: { fontSize: 12, color: theme.colors.emerald800, fontWeight: '600', flex: 1 }
});

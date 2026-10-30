import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Clock, FileText, Award, BookOpen } from 'lucide-react-native';
import { theme } from '@/src/theme';

export default function QuickTabs({
  activeTab, byCourse, leaveRequests, records, setActiveTab,
}: any) {
  return (
          <View style={styles.tabContainer}>
            <Pressable
              onPress={() => setActiveTab('overview')}
              style={[styles.tabBtn, activeTab === 'overview' && styles.tabBtnActive]}
             accessibilityLabel="Summary" accessibilityRole="button">
              <Award size={16} color={activeTab === 'overview' ? theme.colors.brand : theme.colors.muted} />
              <Text style={[styles.tabBtnText, activeTab === 'overview' && styles.tabBtnTextActive]}>
                Summary
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setActiveTab('courses')}
              style={[styles.tabBtn, activeTab === 'courses' && styles.tabBtnActive]}
             accessibilityLabel="Courses (" accessibilityRole="button">
              <BookOpen size={16} color={activeTab === 'courses' ? theme.colors.brand : theme.colors.muted} />
              <Text style={[styles.tabBtnText, activeTab === 'courses' && styles.tabBtnTextActive]}>
                Courses ({byCourse.length})
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setActiveTab('timeline')}
              style={[styles.tabBtn, activeTab === 'timeline' && styles.tabBtnActive]}
             accessibilityLabel="Recent (" accessibilityRole="button">
              <Clock size={16} color={activeTab === 'timeline' ? theme.colors.brand : theme.colors.muted} />
              <Text style={[styles.tabBtnText, activeTab === 'timeline' && styles.tabBtnTextActive]}>
                Recent ({records.length})
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setActiveTab('leaves')}
              style={[styles.tabBtn, activeTab === 'leaves' && styles.tabBtnActive]}
             accessibilityLabel="Leaves (" accessibilityRole="button">
              <FileText size={16} color={activeTab === 'leaves' ? theme.colors.brand : theme.colors.muted} />
              <Text style={[styles.tabBtnText, activeTab === 'leaves' && styles.tabBtnTextActive]}>
                Leaves ({(leaveRequests || []).length})
              </Text>
            </Pressable>
          </View>
  );
}

const styles = StyleSheet.create({
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(4),
    marginTop: theme.spacing.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 10,
    borderRadius: theme.radius.md,
  },
  tabBtnActive: {
    backgroundColor: theme.colors.brandTertiary,
  },
  tabBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.muted,
  },
  tabBtnTextActive: {
    color: theme.colors.brand,
    fontWeight: '700',
  }
});

import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '@/src/theme';
import { Card, SectionTitle, GradientButton, BadgePill, TabSelector, EmptyState, PageHeader } from '@/src/ui';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import {
  GraduationCap, UserPlus, Search, CheckCircle2,
  Clock, FileText, BookOpen, Award, Sparkles, Send, ShieldCheck
} from 'lucide-react-native';
import { api } from '@/src/api';
import { useFetch, useMutate } from '@/src/hooks/useFetch';
import { useUnsavedChangesGuard } from '@/src/hooks/useUnsavedChangesGuard';

export default function AdmissionScreen() {
  const [activeTab, setActiveTab] = useState<'apply' | 'track' | 'courses'>('apply');
  const [applicantName, setApplicantName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [course, setCourse] = useState('B.Tech Computer Science');
  const [previousMarks, setPreviousMarks] = useState('');

  const [searchAppNo, setSearchAppNo] = useState('');
  const [trackedApp, setTrackedApp] = useState<any>(null);

  const { mutate: submitApplication, loading: submitting } = useMutate('/admission/apply');

  // FUNC-006: warn before wiping a half-filled application form.
  useUnsavedChangesGuard(Boolean(applicantName.trim() || email.trim() || phone.trim() || previousMarks.trim()));

  const AVAILABLE_COURSES = [
    { title: 'B.Tech Computer Science & Eng.', duration: '4 Years', fee: '₹1,50,000/yr', seats: 120 },
    { title: 'B.Tech Artificial Intelligence & Data Science', duration: '4 Years', fee: '₹1,60,000/yr', seats: 60 },
    { title: 'Master of Business Administration (MBA)', duration: '2 Years', fee: '₹2,00,000/yr', seats: 90 },
    { title: 'Bachelor of Business Administration (BBA)', duration: '3 Years', fee: '₹90,000/yr', seats: 60 },
    { title: 'B.Sc Data Science & Analytics', duration: '3 Years', fee: '₹80,000/yr', seats: 60 },
  ];

  const handleApply = async () => {
    if (!applicantName.trim() || !email.trim() || !phone.trim()) {
      return Alert.alert('Incomplete Form', 'Please fill in applicant name, email, and phone number.');
    }

    try {
      const res: any = await submitApplication({
        applicantName: applicantName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        course,
        previousMarks: previousMarks.trim() || '85%',
      });

      const appNo = res?.applicationNo || res?.application?.applicationNo;
      if (!appNo) {
        throw new Error('Server did not return an application number. Please try again.');
      }
      Alert.alert(
        'Application Submitted!',
        `Your application number is ${appNo}. Use this token to track your admission status.`
      );

      setSearchAppNo(appNo);
      setApplicantName('');
      setEmail('');
      setPhone('');
      setPreviousMarks('');
      setActiveTab('track');
    } catch (err: any) {
      Alert.alert('Submission Error', err.message || 'Failed to submit application.');
    }
  };

  const handleTrack = async () => {
    const query = searchAppNo.trim();
    if (!query) return Alert.alert('Error', 'Enter an application number or email.');
    try {
      const param = query.includes('@')
        ? `email=${encodeURIComponent(query)}`
        : `applicationNo=${encodeURIComponent(query)}`;
      const res: any = await api(`/admission/status?${param}`);
      const app = res?.application || res;
      if (!app || (!app.applicationNo && !app.status)) {
        setTrackedApp(null);
        return Alert.alert('Not Found', 'No matching admission application was found.');
      }
      setTrackedApp(app);
    } catch (err: any) {
      setTrackedApp(null);
      Alert.alert('Not Found', err?.message || 'Application details not found.');
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'accepted': return theme.colors.success;
      case 'shortlisted': return theme.colors.info;
      case 'under_review': return theme.colors.warning;
      case 'rejected': return theme.colors.error;
      default: return theme.colors.gray500;
    }
  };

  return (
    <ErrorBoundary>
      <SafeAreaView style={styles.container}>
        {/* Header */}
        <PageHeader
          title="Student Admissions"
          subtitle="Prospective Student Portal & Admission Tracker"
          tone="dark"
          gradient={[theme.colors.emerald600, theme.colors.emerald700]}
          testID="back-btn"
          rightAction={<GraduationCap color={theme.colors.white} size={24} />}
          style={{ borderBottomLeftRadius: 20, borderBottomRightRadius: 20, overflow: 'hidden' }}
        >
          <View style={{ paddingHorizontal: theme.screen.pad(16), paddingBottom: 20 }}>
            <TabSelector
              tabs={[
                { key: 'apply', label: 'Apply Online' },
                { key: 'track', label: 'Track Application' },
                { key: 'courses', label: 'Courses Guide' },
              ]}
              activeTab={activeTab}
              onSelect={(tab: any) => setActiveTab(tab)}
            />
          </View>
        </PageHeader>

        <ScrollView style={styles.content} contentContainerStyle={styles.contentContainer}>
          {activeTab === 'apply' ? (
            <Card style={styles.card}>
              <SectionTitle title="New Student Application" icon={UserPlus} />

              <Text style={styles.inputLabel}>Full Name of Applicant *</Text>
              <TextInput
                style={styles.textInput}
                placeholder="e.g. Rahul Sharma"
                placeholderTextColor={theme.colors.gray400}
                value={applicantName}
                onChangeText={setApplicantName}
              />

              <Text style={styles.inputLabel}>Email Address *</Text>
              <TextInput
                style={styles.textInput}
                placeholder="e.g. rahul.sharma@gmail.com"
                keyboardType="email-address"
                placeholderTextColor={theme.colors.gray400}
                value={email}
                onChangeText={setEmail}
              />

              <Text style={styles.inputLabel}>Contact Phone Number *</Text>
              <TextInput
                style={styles.textInput}
                placeholder="e.g. +91 9876543210"
                keyboardType="phone-pad"
                placeholderTextColor={theme.colors.gray400}
                value={phone}
                onChangeText={setPhone}
              />

              <Text style={styles.inputLabel}>Select Course / Program *</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.courseChipScroll}>
                {AVAILABLE_COURSES.map(c => (
                  <Pressable
                    key={c.title}
                    style={[styles.courseChip, course === c.title && styles.courseChipActive]}
                    onPress={() => setCourse(c.title)}
                   accessibilityLabel={`c.title`} accessibilityRole="button">
                    <Text style={[styles.courseChipText, course === c.title && styles.courseChipTextActive]}>
                      {c.title}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>

              <Text style={styles.inputLabel}>Previous Qualifying Marks / CGPA</Text>
              <TextInput
                style={styles.textInput}
                placeholder="e.g. 88% in 12th Board / 8.5 CGPA"
                placeholderTextColor={theme.colors.gray400}
                value={previousMarks}
                onChangeText={setPreviousMarks}
              />

              <View style={styles.infoBox}>
                <Sparkles size={18} color={theme.colors.emerald600} />
                <Text style={styles.infoBoxText}>
                  Upon submission, an instant Application ID will be generated for counseling and status tracking.
                </Text>
              </View>

              <GradientButton
                title={submitting ? 'Submitting...' : 'Submit Admission Application'}
                onPress={handleApply}
                disabled={submitting}
              />
            </Card>
          ) : activeTab === 'track' ? (
            <View>
              <Card style={styles.card}>
                <SectionTitle title="Track Application Status" icon={Search} />
                <Text style={styles.inputLabel}>Application Number or Email</Text>
                <View style={styles.searchRow}>
                  <TextInput
                    style={[styles.textInput, styles.searchInput]}
                    placeholder="e.g. ADM-883921"
                    placeholderTextColor={theme.colors.gray400}
                    value={searchAppNo}
                    onChangeText={setSearchAppNo}
                  />
                  <Pressable style={styles.searchBtn} onPress={handleTrack} accessibilityLabel="Track application" accessibilityRole="button" hitSlop={8}>
                    <Search color={theme.colors.white} size={18} />
                  </Pressable>
                </View>
              </Card>

              {trackedApp ? (
                <Card style={styles.card}>
                  <View style={styles.statusHeader}>
                    <View>
                      <Text style={styles.appNoText}>App No: {trackedApp.applicationNo}</Text>
                      <Text style={styles.appCourseText}>{trackedApp.course}</Text>
                    </View>
                    <BadgePill
                      label={trackedApp.status.toUpperCase()}
                      color={getStatusColor(trackedApp.status)}
                    />
                  </View>

                  <View style={styles.divider} />

                  <Text style={styles.timelineTitle}>Admission Timeline Progress:</Text>
                  <View style={styles.timelineItem}>
                    <CheckCircle2 size={18} color={theme.colors.success} />
                    <Text style={styles.timelineText}>1. Application Received & Registered</Text>
                  </View>
                  <View style={styles.timelineItem}>
                    <Clock size={18} color={theme.colors.warning} />
                    <Text style={styles.timelineText}>2. Document Verification & Merit Assessment</Text>
                  </View>
                  <View style={styles.timelineItem}>
                    <Award size={18} color={theme.colors.gray400} />
                    <Text style={styles.timelineTextDisabled}>3. Merit List Shortlisting & Counseling Slot</Text>
                  </View>
                  <View style={styles.timelineItem}>
                    <GraduationCap size={18} color={theme.colors.gray400} />
                    <Text style={styles.timelineTextDisabled}>4. Seat Confirmation & Fee Payment</Text>
                  </View>
                </Card>
              ) : null}
            </View>
          ) : (
            <View>
              <SectionTitle title="Degree Programs & Fee Structure" icon={BookOpen} />
              {AVAILABLE_COURSES.map((c, idx) => (
                <Card key={idx} style={styles.courseCard}>
                  <Text style={styles.courseTitle}>{c.title}</Text>
                  <View style={styles.courseMetaRow}>
                    <BadgePill label={`Duration: ${c.duration}`} color={theme.colors.emerald600} />
                    <BadgePill label={`Seats: ${c.seats}`} color={theme.colors.info} />
                  </View>
                  <Text style={styles.courseFeeText}>Academic Fee: {c.fee}</Text>
                </Card>
              ))}
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.gray50,
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    padding: theme.screen.pad(16),
  },
  card: {
    padding: theme.screen.pad(16),
    marginBottom: 14,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.gray700,
    marginTop: 10,
    marginBottom: 6,
  },
  textInput: {
    backgroundColor: theme.colors.gray100,
    borderRadius: 8,
    paddingHorizontal: theme.screen.pad(12),
    paddingVertical: 10,
    fontSize: 14,
    color: theme.colors.gray900,
  },
  courseChipScroll: {
    marginVertical: 4,
  },
  courseChip: {
    backgroundColor: theme.colors.gray200,
    paddingHorizontal: theme.screen.pad(12),
    paddingVertical: 8,
    borderRadius: 8,
    marginRight: 8,
  },
  courseChipActive: {
    backgroundColor: theme.colors.emerald600,
  },
  courseChipText: {
    fontSize: 12,
    color: theme.colors.gray700,
    fontWeight: '500',
  },
  courseChipTextActive: {
    color: theme.colors.white,
    fontWeight: '700',
  },
  infoBox: {
    flexDirection: 'row',
    backgroundColor: theme.colors.emerald50,
    padding: theme.screen.pad(12),
    borderRadius: 8,
    alignItems: 'center',
    gap: 10,
    marginVertical: 16,
  },
  infoBoxText: {
    flex: 1,
    fontSize: 12,
    color: theme.colors.emerald800,
    lineHeight: 16,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: {
    flex: 1,
  },
  searchBtn: {
    backgroundColor: theme.colors.emerald600,
    paddingHorizontal: theme.screen.pad(16),
    paddingVertical: 12,
    borderRadius: 8,
  },
  statusHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  appNoText: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.colors.gray900,
  },
  appCourseText: {
    fontSize: 13,
    color: theme.colors.emerald600,
    fontWeight: '600',
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: theme.colors.gray200,
    marginVertical: 12,
  },
  timelineTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.gray700,
    marginBottom: 10,
  },
  timelineItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  timelineText: {
    fontSize: 13,
    color: theme.colors.gray800,
    fontWeight: '500',
  },
  timelineTextDisabled: {
    fontSize: 13,
    color: theme.colors.gray400,
  },
  courseCard: {
    marginBottom: 10,
    padding: theme.screen.pad(14),
  },
  courseTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.colors.gray900,
  },
  courseMetaRow: {
    flexDirection: 'row',
    gap: 8,
    marginVertical: 8,
  },
  courseFeeText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.emerald600,
  },
});

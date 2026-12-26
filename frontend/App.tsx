import React from 'react';
import { StatusBar } from 'react-native';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';

import { ErrorBoundary } from './src/ErrorBoundary';
import { navigationRef } from './src/navigation/navigation-ref';
import { flushPendingNavigation } from './src/navigation/router';
import { AuthProvider } from './src/providers/AuthContext';
import { ToastProvider } from './src/providers/ToastContext';
import { NetworkBanner } from './src/components/NetworkBanner';
import { RazorpayCheckoutHost } from './src/components/RazorpayCheckoutModal';
import { theme } from './src/theme';

const NAV_THEME = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: theme.colors.surface,
    card: theme.colors.surfaceSecondary,
  },
};

// Synchronously resolve each screen module on first visit instead of throwing
// React.lazy Promises against a top-level Suspense around RootStack.Navigator
// (which unmounts/remounts Android ScreenStack mid-transition).
function LS<P extends object = any>(
  load: () => { default: React.ComponentType<P> },
): React.ComponentType<P> {
  let Cached: React.ComponentType<P> | null = null;
  return function RouteScreen(props: P) {
    if (!Cached) {
      Cached = load().default;
    }
    const Component = Cached;
    return <Component {...props} />;
  };
}

// ── Role-based navigators — only the active role's code is loaded ──
const StudentTabNavigator = LS(() => require('./src/navigation/StudentNavigator'));
const ParentTabNavigator = LS(() => require('./src/navigation/ParentNavigator'));
const FacultyTabNavigator = LS(() => require('./src/navigation/FacultyNavigator'));
const CollegeAdminTabNavigator = LS(() => require('./src/navigation/CollegeAdminNavigator'));
const SuperAdminTabNavigator = LS(() => require('./src/navigation/SuperAdminNavigator'));
const StaffTabNavigator = LS(() => require('./src/navigation/StaffNavigator'));

// ── Auth screens ──
const IndexScreen = LS(() => require('./app/index'));
const LandingScreen = LS(() => require('./app/landing'));
const LoginScreen = LS(() => require('./app/login'));
const PhoneOTPLoginScreen = LS(() => require('./app/phone-login'));

// ── Role sub-screens ──
const StudentFeesScreen = LS(() => require('./app/(student)/fees'));
const ParentAiScreen = LS(() => require('./app/(parent)/ai'));
const FacultyExamGeneratorScreen = LS(() => require('./app/(faculty)/exam-generator'));
const FacultyQuestionPaperScreen = LS(() => require('./app/(faculty)/question-paper'));
const CollegeAdminPaymentsScreen = LS(() => require('./app/(college_admin)/payments'));
const SuperAdminPaymentGatewayScreen = LS(() => require('./app/(super_admin)/payment-gateway'));
const SuperAdminSubscriptionsScreen = LS(() => require('./app/(super_admin)/subscriptions'));
const CollegeAdminSubscriptionScreen = LS(() => require('./app/(college_admin)/subscription'));
const CollegeAdminHostelAdminScreen = LS(() => require('./app/(college_admin)/hostel-admin'));
const CollegeAdminPaymentSettingsScreen = LS(() => require('./app/(college_admin)/payment-settings'));
const CollegeAdminGoogleSettingsScreen = LS(() => require('./app/(college_admin)/google-settings'));
const CollegeAdminCareerHubScreen = LS(() => require('./app/(college_admin)/career-hub'));
const CollegeAdminPlacementsScreen = LS(() => require('./app/(college_admin)/placements'));
const CollegeAdminAssessmentsAdminScreen = LS(() => require('./app/(college_admin)/assessments-admin'));
const CollegeAdminMentorshipAdminScreen = LS(() => require('./app/(college_admin)/mentorship-admin'));
const CollegeAdminSkillAdminScreen = LS(() => require('./app/(college_admin)/skill-admin'));
const CollegeAdminAcademicManagementScreen = LS(() => require('./app/(college_admin)/academic-management'));
const CollegeAdminAcademicEnrollmentScreen = LS(() => require('./app/(college_admin)/academic-enrollment'));

// ── Shared screens ──
const AnalyticsScreen = LS(() => require('./app/analytics'));
const AttendanceScreen = LS(() => require('./app/attendance'));
const AttendanceLiveScreen = LS(() => require('./app/attendance-live'));
const AttendanceAdvancedScreen = LS(() => require('./app/attendance-advanced'));
const AttendanceLiveAdvancedScreen = LS(() => require('./app/attendance-live-advanced'));
const AttendanceHistoryScreen = LS(() => require('./app/attendance-history'));
const FacultyAttendanceScreen = LS(() => require('./app/faculty-attendance'));
const FacultyAttendanceCourseScreen = LS(() => require('./app/faculty-attendance-course'));
const LeaveManagementScreen = LS(() => require('./app/leave-management'));
const ChatScreen = LS(() => require('./app/chat'));
const EventsScreen = LS(() => require('./app/events'));
const ExamsScreen = LS(() => require('./app/exams'));
const FeesScreen = LS(() => require('./app/fees'));
const GrievancesScreen = LS(() => require('./app/grievances'));
const HostelScreen = LS(() => require('./app/hostel'));
const IdCardScreen = LS(() => require('./app/id-card'));
const LibraryScreen = LS(() => require('./app/library'));
const NotesScreen = LS(() => require('./app/notes'));
const NotificationsScreen = LS(() => require('./app/notifications'));
const PlacementScreen = LS(() => require('./app/placement'));
const ResultsScreen = LS(() => require('./app/results'));
const ScanScreen = LS(() => require('./app/scan'));
const SelfieScreen = LS(() => require('./app/selfie'));
const SessionScreen = LS(() => require('./app/session'));
const StartSessionScreen = LS(() => require('./app/start-session'));
const TransportScreen = LS(() => require('./app/transport'));
const VisitorManagementScreen = LS(() => require('./app/visitor'));
const ComplaintManagementScreen = LS(() => require('./app/complaints'));
const AssetManagementScreen = LS(() => require('./app/assets'));
const PushNotificationsScreen = LS(() => require('./app/push-notifications'));
const EmailIntegrationScreen = LS(() => require('./app/email'));
const WhatsAppIntegrationScreen = LS(() => require('./app/whatsapp'));
const AssignmentCheckerScreen = LS(() => require('./app/assignment-checker'));
const ReportCardScreen = LS(() => require('./app/report-card'));
const CareerAdvisorScreen = LS(() => require('./app/career-advisor'));
const ResumeBuilderScreen = LS(() => require('./app/resume-builder'));
const InterviewPracticeScreen = LS(() => require('./app/interview-practice'));
const StudyPlannerScreen = LS(() => require('./app/study-planner'));
const BusTrackingScreen = LS(() => require('./app/bus-tracking'));
const LiveClassesScreen = LS(() => require('./app/live-classes'));
const LiveClassRoomScreen = LS(() => require('./app/live-class'));
const SkillAssessmentScreen = LS(() => require('./app/skill-assessment'));
const AssessmentAttemptScreen = LS(() => require('./app/assessment-attempt'));
const MentorshipScreen = LS(() => require('./app/mentorship'));
const SkillProfileScreen = LS(() => require('./app/skill-profile'));
const CareerDashboardScreen = LS(() => require('./app/career-dashboard'));
const FaceEnrollScreen = LS(() => require('./app/face-enroll'));
const EditProfileScreen = LS(() => require('./app/edit-profile'));
const GatePassScreen = LS(() => require('./app/gatepass'));
const CanteenScreen = LS(() => require('./app/canteen'));
const AdmissionScreen = LS(() => require('./app/admission'));
const CompanyErpScreen = LS(() => require('./app/company-erp'));
// FUNC-009: debug screenshot screen — registered only in dev builds so the
// route never ships in a release bundle.
const ScreenshotTestScreen = __DEV__ ? LS(() => require('./app/screenshot-test')) : null;
const LocalShareHomeScreen = LS(() => require('./app/localshare-home'));
const LocalShareCreateScreen = LS(() => require('./app/localshare-create'));
const LocalShareActiveScreen = LS(() => require('./app/localshare-active'));
const LocalShareJoinScreen = LS(() => require('./app/localshare-join'));
const LocalShareTransferScreen = LS(() => require('./app/localshare-transfer'));
const LocalShareHistoryScreen = LS(() => require('./app/localshare-history'));

// ── Exam Prep screens ──
const ExamPrepDashboardScreen = LS(() => require('./app/exam-prep-dashboard'));
const ExamPrepPracticeScreen = LS(() => require('./app/exam-prep-practice'));
const ExamPrepQuestionBankScreen = LS(() => require('./app/exam-prep-question-bank'));
const ExamPrepQuestionManagerScreen = LS(() => require('./app/exam-prep-question-manager'));
const ExamPrepQuizBuilderScreen = LS(() => require('./app/exam-prep-quiz-builder'));
const ExamPrepAttemptScreen = LS(() => require('./app/exam-prep-attempt'));
const ExamPrepBookmarksScreen = LS(() => require('./app/exam-prep-bookmarks'));

const RootStack = createNativeStackNavigator();

export default function App() {
  return (
    <ErrorBoundary>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: theme.colors.surface }}>
        <SafeAreaProvider initialMetrics={initialWindowMetrics}>
          <StatusBar
            barStyle="dark-content"
            backgroundColor={theme.colors.surface}
            translucent={false}
          />
          <AuthProvider>
            <ToastProvider>
              <BottomSheetModalProvider>
                <NetworkBanner />
                <RazorpayCheckoutHost />
                <NavigationContainer
                  ref={navigationRef}
                  theme={NAV_THEME}
                  onReady={flushPendingNavigation}
                >
                <RootStack.Navigator
                  initialRouteName="/"
                  screenOptions={{
                    headerShown: false,
                    contentStyle: { backgroundColor: theme.colors.surface },
                  }}
                >
                  <RootStack.Screen name="/" component={IndexScreen} />
                  <RootStack.Screen name="/landing" component={LandingScreen} />
                  <RootStack.Screen name="/login" component={LoginScreen} />
                  <RootStack.Screen name="/(student)" component={StudentTabNavigator} />
                  <RootStack.Screen name="/(parent)" component={ParentTabNavigator} />
                  <RootStack.Screen name="/(faculty)" component={FacultyTabNavigator} />
                  <RootStack.Screen name="/(college_admin)" component={CollegeAdminTabNavigator} />
                  <RootStack.Screen name="/(super_admin)" component={SuperAdminTabNavigator} />
                  <RootStack.Screen name="/(staff)" component={StaffTabNavigator} />
                  <RootStack.Screen name="/(student)/fees" component={StudentFeesScreen} />
                  <RootStack.Screen name="/(faculty)/exam-generator" component={FacultyExamGeneratorScreen} />
                  <RootStack.Screen name="/(college_admin)/payments" component={CollegeAdminPaymentsScreen} />
                  <RootStack.Screen name="/(college_admin)/payment-settings" component={CollegeAdminPaymentSettingsScreen} />
                  <RootStack.Screen name="/(super_admin)/payment-gateway" component={SuperAdminPaymentGatewayScreen} />
                  <RootStack.Screen name="/(super_admin)/subscriptions" component={SuperAdminSubscriptionsScreen} />
                  <RootStack.Screen name="/(college_admin)/google-settings" component={CollegeAdminGoogleSettingsScreen} />
                  <RootStack.Screen name="/(college_admin)/subscription" component={CollegeAdminSubscriptionScreen} />
                  <RootStack.Screen name="/subscription" component={CollegeAdminSubscriptionScreen} />
                  <RootStack.Screen name="/(college_admin)/hostel-admin" component={CollegeAdminHostelAdminScreen} />
                  <RootStack.Screen name="/(college_admin)/career-hub" component={CollegeAdminCareerHubScreen} />
                  <RootStack.Screen name="/(college_admin)/placements" component={CollegeAdminPlacementsScreen} />
                  <RootStack.Screen name="/(college_admin)/assessments-admin" component={CollegeAdminAssessmentsAdminScreen} />
                  <RootStack.Screen name="/(college_admin)/mentorship-admin" component={CollegeAdminMentorshipAdminScreen} />
                  <RootStack.Screen name="/(college_admin)/skill-admin" component={CollegeAdminSkillAdminScreen} />
                  <RootStack.Screen name="/(college_admin)/academic-management" component={CollegeAdminAcademicManagementScreen} />
                  <RootStack.Screen name="/(college_admin)/academic-enrollment" component={CollegeAdminAcademicEnrollmentScreen} />
                  <RootStack.Screen name="/analytics" component={AnalyticsScreen} />
                  <RootStack.Screen name="/attendance" component={AttendanceScreen} />
                  <RootStack.Screen name="/attendance-live" component={AttendanceLiveScreen} />
                  <RootStack.Screen name="/attendance-advanced" component={AttendanceAdvancedScreen} />
                  <RootStack.Screen name="/attendance-live-advanced" component={AttendanceLiveAdvancedScreen} />
                  <RootStack.Screen name="/attendance-history" component={AttendanceHistoryScreen} />
                  <RootStack.Screen name="/faculty-attendance" component={FacultyAttendanceScreen} />
                  <RootStack.Screen name="/faculty-attendance-course" component={FacultyAttendanceCourseScreen} />
                  <RootStack.Screen name="/leave-management" component={LeaveManagementScreen} />
                  <RootStack.Screen name="/chat" component={ChatScreen} />
                  <RootStack.Screen name="/events" component={EventsScreen} />
                  <RootStack.Screen name="/exams" component={ExamsScreen} />
                  <RootStack.Screen name="/fees" component={FeesScreen} />
                  <RootStack.Screen name="/grievances" component={GrievancesScreen} />
                  <RootStack.Screen name="/hostel" component={HostelScreen} />
                  <RootStack.Screen name="/id-card" component={IdCardScreen} />
                  <RootStack.Screen name="/library" component={LibraryScreen} />
                  <RootStack.Screen name="/notes" component={NotesScreen} />
                  <RootStack.Screen name="/notifications" component={NotificationsScreen} />
                  <RootStack.Screen name="/placement" component={PlacementScreen} />
                  <RootStack.Screen name="/results" component={ResultsScreen} />
                  <RootStack.Screen name="/scan" component={ScanScreen} />
                  <RootStack.Screen name="/selfie" component={SelfieScreen} />
                  <RootStack.Screen name="/session" component={SessionScreen} />
                  <RootStack.Screen name="/start-session" component={StartSessionScreen} />
                  <RootStack.Screen name="/transport" component={TransportScreen} />
                  <RootStack.Screen name="/phone-login" component={PhoneOTPLoginScreen} options={{ headerShown: false }} />
                  <RootStack.Screen name="/visitor" component={VisitorManagementScreen} />
                  <RootStack.Screen name="/complaints" component={ComplaintManagementScreen} />
                  <RootStack.Screen name="/assets" component={AssetManagementScreen} />
                  <RootStack.Screen name="/push-notifications" component={PushNotificationsScreen} />
                  <RootStack.Screen name="/email" component={EmailIntegrationScreen} />
                  <RootStack.Screen name="/whatsapp" component={WhatsAppIntegrationScreen} />
                  <RootStack.Screen name="/(parent)/ai" component={ParentAiScreen} />
                  <RootStack.Screen name="/(faculty)/question-paper" component={FacultyQuestionPaperScreen} />
                  <RootStack.Screen name="/assignment-checker" component={AssignmentCheckerScreen} />
                  <RootStack.Screen name="/report-card" component={ReportCardScreen} />
                  <RootStack.Screen name="/career-advisor" component={CareerAdvisorScreen} />
                  <RootStack.Screen name="/resume-builder" component={ResumeBuilderScreen} />
                  <RootStack.Screen name="/interview-practice" component={InterviewPracticeScreen} />
                  <RootStack.Screen name="/study-planner" component={StudyPlannerScreen} />
                  <RootStack.Screen name="/bus-tracking" component={BusTrackingScreen} />
                  <RootStack.Screen name="/live-classes" component={LiveClassesScreen} />
                  <RootStack.Screen name="/live-class" component={LiveClassRoomScreen} />
                  <RootStack.Screen name="/skill-assessment" component={SkillAssessmentScreen} />
                  <RootStack.Screen name="/assessment-attempt" component={AssessmentAttemptScreen} />
                  <RootStack.Screen name="/mentorship" component={MentorshipScreen} />
                  <RootStack.Screen name="/skill-profile" component={SkillProfileScreen} />
                  <RootStack.Screen name="/career-dashboard" component={CareerDashboardScreen} />
                  <RootStack.Screen name="/face-enroll" component={FaceEnrollScreen} />
                  <RootStack.Screen name="/edit-profile" component={EditProfileScreen} />
                  <RootStack.Screen name="/localshare" component={LocalShareHomeScreen} />
                  <RootStack.Screen name="/localshare-create" component={LocalShareCreateScreen} />
                  <RootStack.Screen name="/localshare-active" component={LocalShareActiveScreen} />
                  <RootStack.Screen name="/localshare-join" component={LocalShareJoinScreen} />
                  <RootStack.Screen name="/localshare-transfer" component={LocalShareTransferScreen} />
                  <RootStack.Screen name="/localshare-history" component={LocalShareHistoryScreen} />
                  <RootStack.Screen name="/exam-prep-dashboard" component={ExamPrepDashboardScreen} />
                  <RootStack.Screen name="/exam-prep-practice" component={ExamPrepPracticeScreen} />
                  <RootStack.Screen name="/exam-prep-question-bank" component={ExamPrepQuestionBankScreen} />
                  <RootStack.Screen name="/exam-prep-question-manager" component={ExamPrepQuestionManagerScreen} />
                  <RootStack.Screen name="/exam-prep-quiz-builder" component={ExamPrepQuizBuilderScreen} />
                  <RootStack.Screen name="/exam-prep-attempt" component={ExamPrepAttemptScreen} />
                  <RootStack.Screen name="/exam-prep-bookmarks" component={ExamPrepBookmarksScreen} />
                  <RootStack.Screen name="/gatepass" component={GatePassScreen} />
                  <RootStack.Screen name="/canteen" component={CanteenScreen} />
                  <RootStack.Screen name="/admission" component={AdmissionScreen} />
                  <RootStack.Screen name="/company-erp" component={CompanyErpScreen} />
                  {ScreenshotTestScreen ? (
                    <RootStack.Screen name="/__screenshots" component={ScreenshotTestScreen} options={{ headerShown: false }} />
                  ) : null}
                </RootStack.Navigator>
              </NavigationContainer>
            </BottomSheetModalProvider>
          </ToastProvider>
          </AuthProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </ErrorBoundary>
  );
}

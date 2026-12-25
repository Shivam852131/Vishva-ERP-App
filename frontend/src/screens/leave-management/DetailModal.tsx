import { extractLeaveType, cleanReason, formatLeaveDate, getTimeAgo, getStatusColor, getStatusIcon } from './helpers';
import sharedStyles from './sharedStyles';
import { View, Text, ScrollView, StyleSheet, Pressable, TextInput, ActivityIndicator, Modal } from 'react-native';
import { CheckCircle2, XCircle, MessageSquare, X, Ban } from 'lucide-react-native';
import { theme } from '@/src/theme';
import Animated, { FadeIn } from 'react-native-reanimated';

export default function DetailModal({
  commentText, handleAction, handleCloseDetailModal, handleWithdraw, isFaculty, processingAction,
  selectedRequest, setCommentText, showDetailModal,
}: any) {
  return (
      <Modal visible={showDetailModal} transparent animationType="slide" onRequestClose={handleCloseDetailModal}>
        <View style={sharedStyles.modalOverlay}>
          <Pressable style={sharedStyles.modalBackdrop} onPress={handleCloseDetailModal}  accessibilityLabel="Close" accessibilityRole="button"/>
          <Animated.View entering={FadeIn} style={sharedStyles.modalContent}>
            <View style={sharedStyles.modalHeader}>
              <Text style={sharedStyles.modalTitle}>Leave Details</Text>
              <Pressable onPress={handleCloseDetailModal} style={sharedStyles.modalClose} accessibilityLabel="Close" accessibilityRole="button" hitSlop={8}>
                <X size={20} color={theme.colors.muted} />
              </Pressable>
            </View>

            {selectedRequest && (
              <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: '65%' }}>
                <View style={[styles.detailStatusBanner, { backgroundColor: getStatusColor(selectedRequest.status) + '15' }]}>
                  {getStatusIcon(selectedRequest.status, 24)}
                  <View>
                    <Text style={[styles.detailStatusTitle, { color: getStatusColor(selectedRequest.status) }]}>
                      {selectedRequest.status.charAt(0).toUpperCase() + selectedRequest.status.slice(1)}
                    </Text>
                    <Text style={styles.detailStatusSub}>Last updated {getTimeAgo(selectedRequest.updated_at)}</Text>
                  </View>
                </View>

                {(() => {
                  const typeInfo = extractLeaveType(selectedRequest.reason);
                  return (
                    <View style={[styles.detailTypeCard, { borderColor: typeInfo.color + '30' }]}>
                      <View style={[styles.detailTypeIcon, { backgroundColor: typeInfo.bgColor }]}>{typeInfo.icon}</View>
                      <View>
                        <Text style={[styles.detailTypeLabel, { color: typeInfo.color }]}>{typeInfo.label}</Text>
                        <Text style={styles.detailTypeSub}>{selectedRequest.course_name || 'General Leave'}</Text>
                      </View>
                    </View>
                  );
                })()}

                <View style={styles.detailGrid}>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailItemLabel}>Student</Text>
                    <Text style={styles.detailItemValue}>{selectedRequest.student_name}</Text>
                  </View>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailItemLabel}>Email</Text>
                    <Text style={styles.detailItemValue}>{selectedRequest.student_email}</Text>
                  </View>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailItemLabel}>Date</Text>
                    <Text style={styles.detailItemValue}>{formatLeaveDate(selectedRequest.date)}</Text>
                  </View>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailItemLabel}>Submitted</Text>
                    <Text style={styles.detailItemValue}>{new Date(selectedRequest.created_at).toLocaleString()}</Text>
                  </View>
                </View>

                <View style={styles.detailReasonSection}>
                  <Text style={styles.detailSectionTitle}>Reason</Text>
                  <Text style={styles.detailReasonText}>{cleanReason(selectedRequest.reason)}</Text>
                </View>

                {selectedRequest.comment && (
                  <View style={styles.detailCommentSection}>
                    <Text style={styles.detailSectionTitle}>Faculty Comment</Text>
                    <View style={styles.detailCommentBox}>
                      <MessageSquare size={14} color={theme.colors.muted} />
                      <Text style={styles.detailCommentText}>{selectedRequest.comment}</Text>
                    </View>
                  </View>
                )}

                <View style={styles.timelineSection}>
                  <Text style={styles.detailSectionTitle}>Timeline</Text>
                  <View style={styles.timeline}>
                    <View style={styles.timelineItem}>
                      <View style={[styles.timelineDot, { backgroundColor: theme.colors.brandPrimary }]} />
                      <View style={styles.timelineLine} />
                      <View>
                        <Text style={styles.timelineTitle}>Request Submitted</Text>
                        <Text style={styles.timelineTime}>{new Date(selectedRequest.created_at).toLocaleString()}</Text>
                      </View>
                    </View>
                    {selectedRequest.status !== 'pending' && (
                      <View style={styles.timelineItem}>
                        <View style={[styles.timelineDot, { backgroundColor: getStatusColor(selectedRequest.status) }]} />
                        <View>
                          <Text style={styles.timelineTitle}>
                            {selectedRequest.status === 'approved' ? 'Approved' : 'Rejected'}
                          </Text>
                          <Text style={styles.timelineTime}>{new Date(selectedRequest.updated_at).toLocaleString()}</Text>
                        </View>
                      </View>
                    )}
                  </View>
                </View>

                {isFaculty && selectedRequest.status === 'pending' && (
                  <View style={styles.actionSection}>
                    <Text style={styles.detailSectionTitle}>Add Comment (optional)</Text>
                    <TextInput
                      style={styles.actionInput}
                      placeholder="Add a comment..."
                      placeholderTextColor={theme.colors.muted}
                      value={commentText}
                      onChangeText={setCommentText}
                      multiline
                    />
                    <View style={styles.actionBtns}>
                      <Pressable
                        style={styles.actionRejectBtn}
                        onPress={() => handleAction(selectedRequest.id, 'rejected')}
                        disabled={!!processingAction}
                       accessibilityLabel="Reject" accessibilityRole="button">
                        {processingAction ? (
                          <ActivityIndicator color={theme.colors.error} size={14} />
                        ) : (
                          <XCircle size={16} color={theme.colors.error} />
                        )}
                        <Text style={styles.actionRejectTxt}>Reject</Text>
                      </Pressable>
                      <Pressable
                        style={styles.actionApproveBtn}
                        onPress={() => handleAction(selectedRequest.id, 'approved')}
                        disabled={!!processingAction}
                       accessibilityLabel="Approve" accessibilityRole="button">
                        {processingAction ? (
                          <ActivityIndicator color={theme.colors.white} size={14} />
                        ) : (
                          <CheckCircle2 size={16} color={theme.colors.white} />
                        )}
                        <Text style={styles.actionApproveTxt}>Approve</Text>
                      </Pressable>
                    </View>
                  </View>
                )}

                {!isFaculty && selectedRequest.status === 'pending' && (
                  <View style={styles.actionSection}>
                    <Pressable
                      style={styles.actionWithdrawBtn}
                      onPress={() => handleWithdraw(selectedRequest.id)}
                      disabled={!!processingAction}
                     accessibilityLabel="Withdraw Request" accessibilityRole="button">
                      {processingAction ? (
                        <ActivityIndicator color={theme.colors.error} size={14} />
                      ) : (
                        <Ban size={16} color={theme.colors.error} />
                      )}
                      <Text style={styles.actionWithdrawTxt}>Withdraw Request</Text>
                    </Pressable>
                  </View>
                )}
              </ScrollView>
            )}
          </Animated.View>
        </View>
      </Modal>
  );
}

const styles = StyleSheet.create({
  detailStatusBanner: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: theme.screen.pad(14), borderRadius: 12, marginBottom: 12 },
  detailStatusTitle: { fontSize: 16, fontWeight: '800' },
  detailStatusSub: { fontSize: 11, color: theme.colors.muted, marginTop: 2 },
  detailTypeCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: theme.screen.pad(12), borderRadius: 10, borderWidth: 1, marginBottom: 12 },
  detailTypeIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  detailTypeLabel: { fontSize: 14, fontWeight: '700' },
  detailTypeSub: { fontSize: 11, color: theme.colors.muted },
  detailGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  detailItem: { flexBasis: '47%', flexGrow: 1, backgroundColor: theme.colors.bg, borderRadius: 8, padding: theme.screen.pad(10) },
  detailItemLabel: { fontSize: 10, fontWeight: '600', color: theme.colors.muted, textTransform: 'uppercase', marginBottom: 2 },
  detailItemValue: { fontSize: 13, fontWeight: '600', color: theme.colors.text },
  detailReasonSection: { marginBottom: 12 },
  detailSectionTitle: { fontSize: 12, fontWeight: '700', color: theme.colors.text, marginBottom: 6, textTransform: 'uppercase' },
  detailReasonText: { fontSize: 14, color: theme.colors.text, lineHeight: 20, backgroundColor: theme.colors.bg, padding: theme.screen.pad(12), borderRadius: 8 },
  detailCommentSection: { marginBottom: 12 },
  detailCommentBox: { flexDirection: 'row', gap: 8, padding: theme.screen.pad(12), backgroundColor: theme.colors.bg, borderRadius: 8, borderWidth: 1, borderColor: theme.colors.border },
  detailCommentText: { fontSize: 13, color: theme.colors.text, flex: 1 },
  timelineSection: { marginBottom: 16 },
  timeline: { paddingLeft: theme.screen.pad(8) },
  timelineItem: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  timelineDot: { width: 10, height: 10, borderRadius: 5, marginTop: 4 },
  timelineLine: { position: 'absolute', left: 4, top: 14, width: 2, height: 20, backgroundColor: theme.colors.border },
  timelineTitle: { fontSize: 13, fontWeight: '600', color: theme.colors.text },
  timelineTime: { fontSize: 11, color: theme.colors.muted, marginTop: 2 },
  actionSection: { marginTop: 4 },
  actionInput: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, paddingHorizontal: theme.screen.pad(14), paddingVertical: 10, fontSize: 13, color: theme.colors.text, backgroundColor: theme.colors.bg, marginBottom: 12, minHeight: 60, textAlignVertical: 'top' },
  actionBtns: { flexDirection: 'row', gap: 10 },
  actionRejectBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderRadius: 10, borderWidth: 1.5, borderColor: theme.colors.error },
  actionRejectTxt: { fontSize: 14, fontWeight: '700', color: theme.colors.error },
  actionApproveBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderRadius: 10, backgroundColor: theme.colors.success },
  actionApproveTxt: { fontSize: 14, fontWeight: '700', color: theme.colors.white },
  actionWithdrawBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderRadius: 10, borderWidth: 1.5, borderColor: theme.colors.error, borderStyle: 'dashed' },
  actionWithdrawTxt: { fontSize: 14, fontWeight: '700', color: theme.colors.error }
});

import { DEPARTMENTS } from './constants';
import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, Modal, ActivityIndicator } from 'react-native';
import { theme } from '@/src/theme';
import { X } from 'lucide-react-native';

export default function BookFormModal({
  editingBookId, formAuthor, formDept, formIsbn, formShelf, formTitle,
  formTotal, handleSaveBook, savingBook, setFormAuthor, setFormDept, setFormIsbn,
  setFormShelf, setFormTitle, setFormTotal, setShowBookForm, showBookForm,
}: any) {
  return (
        <Modal visible={showBookForm} transparent animationType="slide" onRequestClose={() => setShowBookForm(false)}>
          <View style={sharedStyles.modalOverlay}>
            <View style={sharedStyles.modalContent}>
              <View style={sharedStyles.modalHeader}>
                <Text style={sharedStyles.modalTitle}>{editingBookId ? 'Edit Book Catalog' : 'Add New Book to Library'}</Text>
                <Pressable onPress={() => setShowBookForm(false)} style={sharedStyles.closeBtn} accessibilityLabel="Close" accessibilityRole="button" hitSlop={8}>
                  <X size={20} color={theme.colors.muted} />
                </Pressable>
              </View>

              <ScrollView style={{ maxHeight: 400 }}>
                <Text style={sharedStyles.inputLabel}>Book Title *</Text>
                <TextInput
                  style={sharedStyles.input}
                  placeholder="e.g., Introduction to Algorithms"
                  placeholderTextColor={theme.colors.muted}
                  value={formTitle}
                  onChangeText={setFormTitle}
                />

                <Text style={sharedStyles.inputLabel}>Author(s) *</Text>
                <TextInput
                  style={sharedStyles.input}
                  placeholder="e.g., Cormen, Leiserson, Rivest"
                  placeholderTextColor={theme.colors.muted}
                  value={formAuthor}
                  onChangeText={setFormAuthor}
                />

                <Text style={sharedStyles.inputLabel}>Department</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
                  {DEPARTMENTS.filter((d: any) => d !== 'All').map((d: any) => (
                    <Pressable
                      key={d}
                      onPress={() => setFormDept(d)}
                      style={[styles.modalDeptChip, formDept === d && styles.modalDeptChipActive]}
                     accessibilityLabel={`d`} accessibilityRole="button">
                      <Text style={[styles.modalDeptChipText, formDept === d && styles.modalDeptChipTextActive]}>
                        {d}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>

                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={sharedStyles.inputLabel}>ISBN Number</Text>
                    <TextInput
                      style={sharedStyles.input}
                      placeholder="978-0262033848"
                      placeholderTextColor={theme.colors.muted}
                      value={formIsbn}
                      onChangeText={setFormIsbn}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={sharedStyles.inputLabel}>Shelf / Rack</Text>
                    <TextInput
                      style={sharedStyles.input}
                      placeholder="Rack CS-04"
                      placeholderTextColor={theme.colors.muted}
                      value={formShelf}
                      onChangeText={setFormShelf}
                    />
                  </View>
                </View>

                <Text style={sharedStyles.inputLabel}>Total Physical Copies</Text>
                <TextInput
                  style={sharedStyles.input}
                  keyboardType="numeric"
                  placeholder="5"
                  placeholderTextColor={theme.colors.muted}
                  value={formTotal}
                  onChangeText={setFormTotal}
                />
              </ScrollView>

              <Pressable
                testID="submit-book-form-btn"
                disabled={savingBook}
                onPress={handleSaveBook}
                style={sharedStyles.submitBtn}
               accessibilityLabel={`(editingBookId) ? 'Save Changes' : 'Publish Book'`} accessibilityRole="button">
                {savingBook ? (
                  <ActivityIndicator color={theme.colors.white} />
                ) : (
                  <Text style={sharedStyles.submitBtnText}>{editingBookId ? 'Save Changes' : 'Publish Book'}</Text>
                )}
              </Pressable>
            </View>
          </View>
        </Modal>
  );
}

const styles = StyleSheet.create({
  modalDeptChip: { paddingHorizontal: theme.screen.pad(10), paddingVertical: 5, borderRadius: theme.radius.pill, backgroundColor: theme.colors.surfaceTertiary, marginRight: 6 },
  modalDeptChipActive: { backgroundColor: theme.colors.brandPrimary },
  modalDeptChipText: { fontSize: 11, color: theme.colors.muted },
  modalDeptChipTextActive: { color: theme.colors.white, fontWeight: '700' }
});

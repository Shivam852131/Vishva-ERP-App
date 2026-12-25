import { CATEGORY_LABELS, CATEGORY_ICONS, RATING_STEPS } from './constants';
import sharedStyles from './sharedStyles';
import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, Modal, Alert } from 'react-native';
import { X } from 'lucide-react-native';
import { useFetch } from '@/src/hooks/useFetch';
import { api } from '@/src/api';
import type { SkillCatalogItem, SkillEntry } from '@/src/types';
import { theme } from '@/src/theme';
import { ChipBtn, Button } from '@/src/ui';

export default function AddSkillModal({ visible, existing, onClose, onSaved }: {
  visible: boolean;
  existing: SkillEntry[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { data: catalog } = useFetch<SkillCatalogItem[]>(visible ? '/skills/catalog' : null);
  const [selected, setSelected] = useState<SkillCatalogItem | null>(null);
  const [rating, setRating] = useState(60);
  const [busy, setBusy] = useState(false);
  const [category, setCategory] = useState('all');

  const owned = new Set(existing.map(s => s.skill_key));
  const categories = useMemo(() => {
    const keys = Array.from(new Set((catalog || []).map(c => c.category)));
    return ['all', ...keys];
  }, [catalog]);

  const options = useMemo(() => {
    const list = (catalog || []).filter(c => !owned.has(c.skill_key));
    return category === 'all' ? list : list.filter(c => c.category === category);
  }, [catalog, category, existing]);

  const save = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      await api(`/skills/profile/${selected.skill_key}`, {
        method: 'PUT',
        body: JSON.stringify({ selfRating: rating }),
      });
      setSelected(null);
      setRating(60);
      onSaved();
      onClose();
    } catch (e: any) {
      Alert.alert('Could not save', e?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={sharedStyles.sheetBackdrop}>
        <View style={sharedStyles.sheet}>
          <View style={sharedStyles.sheetHeader}>
            <View>
              <Text style={sharedStyles.modalTitle}>Add Skill</Text>
              <Text style={sharedStyles.modalSubtitle}>Select a skill from the catalog</Text>
            </View>
            <Pressable onPress={onClose} style={sharedStyles.closeBtn} accessibilityLabel="Close" accessibilityRole="button" hitSlop={8}>
              <X size={18} color={theme.colors.muted} />
            </Pressable>
          </View>

          <View style={styles.filterBar}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
              {categories.map(c => (
                <ChipBtn
                  key={c}
                  label={c === 'all' ? 'All Skills' : CATEGORY_LABELS[c] || c}
                  active={category === c}
                  onPress={() => setCategory(c)}
                />
              ))}
            </ScrollView>
          </View>

          <ScrollView contentContainerStyle={styles.pickList} style={styles.pickListScroll}>
            {options.length === 0 ? (
              <View style={styles.emptyPick}>
                <Text style={styles.emptyPickText}>All skills in this category are already added.</Text>
              </View>
            ) : (
              options.map(option => (
                <Pressable
                  key={option.skill_key}
                  onPress={() => setSelected(option)}
                  style={[styles.pickRow, selected?.skill_key === option.skill_key && styles.pickRowActive]}
                 accessibilityLabel={`CATEGORY_ICONS[option.category] || '📋'`} accessibilityRole="button">
                  <View style={styles.pickRowContent}>
                    <Text style={styles.pickCategoryIcon}>{CATEGORY_ICONS[option.category] || '📋'}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.pickText, selected?.skill_key === option.skill_key && { color: theme.colors.brandPrimary, fontWeight: '700' }]}>
                        {option.name}
                      </Text>
                      <Text style={styles.pickCategory}>{CATEGORY_LABELS[option.category] || option.category}</Text>
                    </View>
                    {selected?.skill_key === option.skill_key && (
                      <View style={styles.checkCircle}>
                        <Text style={{ color: theme.colors.white, fontSize: 10, fontWeight: '800' }}>✓</Text>
                      </View>
                    )}
                  </View>
                </Pressable>
              ))
            )}
          </ScrollView>

          {selected && (
            <View style={styles.ratingSection}>
              <View style={styles.ratingDivider} />
              <Text style={styles.inputLabel}>Self-rating for {selected.name}</Text>
              <View style={styles.ratingRow}>
                {RATING_STEPS.map(step => (
                  <Pressable
                    key={step.value}
                    onPress={() => setRating(step.value)}
                    style={[styles.ratingChip, rating === step.value && styles.ratingChipOn]}
                   accessibilityLabel={`step.label`} accessibilityRole="button">
                    <Text style={[styles.ratingChipText, rating === step.value && { color: theme.colors.white }]}>{step.label}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.hintText}>
                Self-ratings account for 20% of your proficiency score. Take an assessment to verify.
              </Text>
              <Button label={`Add ${selected.name}`} loading={busy} onPress={save} />
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  filterBar: { marginBottom: theme.spacing.sm },
  filterScroll: { gap: 6 },
  pickList: { gap: 6 },
  pickListScroll: { maxHeight: 200 },
  emptyPick: { padding: theme.screen.pad(20), alignItems: 'center' },
  emptyPickText: { fontSize: 12, color: theme.colors.muted },
  pickRow: {
    padding: theme.screen.pad(10),
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  pickRowActive: { borderColor: theme.colors.brandPrimary, backgroundColor: theme.colors.brandTertiary },
  pickRowContent: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pickCategoryIcon: { fontSize: 16 },
  pickText: { fontSize: 12, color: theme.colors.onSurface },
  pickCategory: { fontSize: 10, color: theme.colors.muted, marginTop: 1 },
  checkCircle: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: theme.colors.brandPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ratingSection: { marginTop: theme.spacing.sm },
  ratingDivider: { height: 1, backgroundColor: theme.colors.border, marginBottom: theme.spacing.sm },
  inputLabel: { fontSize: 11, fontWeight: '700', color: theme.colors.onSurface, marginBottom: 6 },
  ratingRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  ratingChip: {
    paddingHorizontal: theme.screen.pad(10),
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  ratingChipOn: { backgroundColor: theme.colors.brandPrimary, borderColor: theme.colors.brandPrimary },
  ratingChipText: { fontSize: 11, fontWeight: '600', color: theme.colors.onSurface },
  hintText: { fontSize: 10, color: theme.colors.muted, lineHeight: 14, marginTop: 6, marginBottom: 8 }
});

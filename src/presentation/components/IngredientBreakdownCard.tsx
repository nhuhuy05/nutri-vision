import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';
import { SelectableIngredient } from '../hooks/useIngredientAnalysis';
import { IngredientCategory } from '../../domain/entities/IngredientAnalysis';
import { MealType } from '../../domain/entities/MealType';

const CATEGORY_LABELS: Record<IngredientCategory, { label: string; color: string }> = {
  protein: { label: 'Đạm', color: COLORS.purple },
  carb: { label: 'Tinh bột', color: COLORS.accent },
  vegetable: { label: 'Rau củ', color: COLORS.primary },
  fat: { label: 'Chất béo', color: COLORS.yellow },
  seasoning: { label: 'Gia vị', color: COLORS.secondary },
  other: { label: 'Khác', color: COLORS.textSecondary },
};

const MEAL_TYPES: { type: MealType; label: string }[] = [
  { type: 'breakfast', label: 'Sáng' },
  { type: 'lunch', label: 'Trưa' },
  { type: 'dinner', label: 'Tối' },
  { type: 'snack', label: 'Phụ' },
];

interface IngredientBreakdownCardProps {
  dishName?: string;
  summary: string;
  inputType: 'cooked_dish' | 'raw_ingredients' | 'mixed';
  ingredients: SelectableIngredient[];
  totals: {
    totalCalories: number;
    totalProtein: number;
    totalCarbs: number;
    totalFat: number;
  };
  selectedMealType: MealType;
  isSaving: boolean;
  onSelectMealType: (type: MealType) => void;
  onToggleIngredient: (id: string) => void;
  onAdjustGrams: (id: string, delta: number) => void;
  onSaveToDiary: () => void;
  quickAddChoices?: { id: string; name: string; defaultGrams: number }[];
  onQuickAddIngredient?: (id: string) => void;
}

export function IngredientBreakdownCard({
  dishName,
  summary,
  inputType,
  ingredients,
  totals,
  selectedMealType,
  isSaving,
  onSelectMealType,
  onToggleIngredient,
  onAdjustGrams,
  onSaveToDiary,
  quickAddChoices,
  onQuickAddIngredient,
}: IngredientBreakdownCardProps) {
  const selectedCount = ingredients.filter((i) => i.selected).length;
  const inputTypeLabel =
    inputType === 'cooked_dish'
      ? 'Món ăn đã nấu'
      : inputType === 'raw_ingredients'
        ? 'Nguyên liệu thô'
        : 'Nguyên liệu & món ăn';

  return (
    <View style={styles.container}>
      {/* Summary Header */}
      <View style={styles.summaryCard}>
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.dishTitle}>
              {dishName || 'Kết quả phân tích nguyên liệu'}
            </Text>
            <Text style={styles.summaryText}>{summary}</Text>
          </View>
          <View style={styles.typeBadge}>
            <Text style={styles.typeBadgeText}>{inputTypeLabel}</Text>
          </View>
        </View>

        <View style={styles.totalsRow}>
          <View style={styles.calBox}>
            <Text style={styles.calValue}>{totals.totalCalories}</Text>
            <Text style={styles.calUnit}>kcal</Text>
          </View>
          <View style={styles.macroGrid}>
            <View style={styles.macroCell}>
              <Text style={styles.macroNum}>{totals.totalProtein}g</Text>
              <Text style={styles.macroLabel}>Đạm</Text>
            </View>
            <View style={styles.macroCell}>
              <Text style={styles.macroNum}>{totals.totalCarbs}g</Text>
              <Text style={styles.macroLabel}>Tinh bột</Text>
            </View>
            <View style={styles.macroCell}>
              <Text style={styles.macroNum}>{totals.totalFat}g</Text>
              <Text style={styles.macroLabel}>Chất béo</Text>
            </View>
          </View>
        </View>
      </View>

      {/* Ingredient List */}
      <Text style={styles.sectionTitle}>
        Chi tiết từng nguyên liệu ({selectedCount}/{ingredients.length} đang chọn)
      </Text>
      <Text style={styles.sectionHint}>
        Chạm để chọn/bỏ nguyên liệu hoặc điều chỉnh khối lượng (g) — calo tự động cập nhật:
      </Text>

      {ingredients.map((item) => {
        const cat = CATEGORY_LABELS[item.category] || CATEGORY_LABELS.other;
        return (
          <View
            key={item.id}
            style={[styles.ingredientCard, !item.selected && styles.ingredientCardMuted]}
          >
            <View style={styles.ingredientTopRow}>
              <TouchableOpacity
                style={styles.checkboxRow}
                onPress={() => onToggleIngredient(item.id)}
                activeOpacity={0.7}
              >
                <Ionicons
                  name={item.selected ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={item.selected ? COLORS.primary : COLORS.textMuted}
                />
                <View style={{ flex: 1 }}>
                  <View style={styles.nameBadgeRow}>
                    <Text
                      style={[
                        styles.ingredientName,
                        !item.selected && styles.ingredientNameMuted,
                      ]}
                    >
                      {item.name}
                    </Text>
                    <View
                      style={[
                        styles.catBadge,
                        { backgroundColor: `${cat.color}18` },
                      ]}
                    >
                      <Text style={[styles.catBadgeText, { color: cat.color }]}>
                        {cat.label}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.confidenceText}>
                    Độ tin cậy: {Math.round(item.confidence * 100)}%
                  </Text>
                </View>
              </TouchableOpacity>

              {/* Gram Stepper */}
              <View style={styles.stepperRow}>
                <TouchableOpacity
                  style={styles.stepBtn}
                  onPress={() => onAdjustGrams(item.id, -25)}
                >
                  <Ionicons name="remove" size={14} color={COLORS.text} />
                </TouchableOpacity>
                <Text style={styles.gramText}>{item.estimatedGrams}g</Text>
                <TouchableOpacity
                  style={styles.stepBtn}
                  onPress={() => onAdjustGrams(item.id, 25)}
                >
                  <Ionicons name="add" size={14} color={COLORS.text} />
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.macroPillRow}>
              <Text style={styles.macroPill}>🔥 {item.calories} kcal</Text>
              <Text style={styles.macroPill}>P: {item.protein}g</Text>
              <Text style={styles.macroPill}>C: {item.carbs}g</Text>
              <Text style={styles.macroPill}>F: {item.fat}g</Text>
            </View>
          </View>
        );
      })}

      {/* Quick Add Pantry Ingredients */}
      {quickAddChoices && quickAddChoices.length > 0 && onQuickAddIngredient && (
        <View style={styles.quickAddSection}>
          <Text style={styles.quickAddTitle}>
            + Bổ sung nhanh nguyên liệu sẵn có trong bếp:
          </Text>
          <View style={styles.quickAddChips}>
            {quickAddChoices.map((choice) => (
              <TouchableOpacity
                key={choice.id}
                style={styles.quickAddChip}
                onPress={() => onQuickAddIngredient(choice.id)}
                activeOpacity={0.75}
              >
                <Ionicons name="add-circle-outline" size={14} color={COLORS.primary} />
                <Text style={styles.quickAddChipText}>{choice.name}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}

      {/* Quick Save to Diary */}
      <View style={styles.saveBox}>
        <Text style={styles.saveLabel}>Lưu tổng dinh dưỡng vào nhật ký:</Text>
        <View style={styles.mealRow}>
          {MEAL_TYPES.map((m) => (
            <TouchableOpacity
              key={m.type}
              style={[
                styles.mealChip,
                selectedMealType === m.type && styles.mealChipActive,
              ]}
              onPress={() => onSelectMealType(m.type)}
            >
              <Text
                style={[
                  styles.mealChipText,
                  selectedMealType === m.type && styles.mealChipTextActive,
                ]}
              >
                {m.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity
          style={[
            styles.saveBtn,
            (isSaving || selectedCount === 0) && styles.saveBtnDisabled,
          ]}
          onPress={onSaveToDiary}
          disabled={isSaving || selectedCount === 0}
        >
          <Ionicons name="checkmark-circle-outline" size={18} color="#FFFFFF" />
          <Text style={styles.saveBtnText}>
            {isSaving
              ? 'Đang lưu...'
              : `Lưu ${totals.totalCalories} kcal vào nhật ký`}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 16,
  },
  summaryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  dishTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.text,
  },
  summaryText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 3,
    lineHeight: 17,
  },
  typeBadge: {
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  typeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  totalsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  calBox: {
    paddingRight: 16,
    borderRightWidth: 1,
    borderRightColor: COLORS.borderLight,
    alignItems: 'center',
  },
  calValue: {
    fontSize: 24,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  calUnit: {
    fontSize: 11,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  macroGrid: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingLeft: 8,
  },
  macroCell: {
    alignItems: 'center',
  },
  macroNum: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
  },
  macroLabel: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.text,
  },
  sectionHint: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
    marginBottom: 10,
  },
  ingredientCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  ingredientCardMuted: {
    opacity: 0.55,
    backgroundColor: COLORS.background,
  },
  ingredientTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  checkboxRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  nameBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  ingredientName: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
  },
  ingredientNameMuted: {
    textDecorationLine: 'line-through',
    color: COLORS.textMuted,
  },
  catBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  catBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  confidenceText: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.background,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 2,
    gap: 6,
  },
  stepBtn: {
    width: 24,
    height: 24,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gramText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
    minWidth: 38,
    textAlign: 'center',
  },
  macroPillRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 8,
    flexWrap: 'wrap',
  },
  macroPill: {
    fontSize: 11,
    color: COLORS.textSecondary,
    backgroundColor: COLORS.background,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  saveBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    marginTop: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  quickAddSection: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    marginTop: 4,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  quickAddTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
    marginBottom: 8,
  },
  quickAddChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  quickAddChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
  },
  quickAddChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primaryDark,
  },
  saveLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
    marginBottom: 8,
  },
  mealRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  mealChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: COLORS.borderLight,
    alignItems: 'center',
  },
  mealChipActive: {
    backgroundColor: COLORS.primary,
  },
  mealChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.text,
  },
  mealChipTextActive: {
    color: '#FFFFFF',
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary,
    paddingVertical: 11,
    borderRadius: 10,
    gap: 6,
  },
  saveBtnDisabled: {
    opacity: 0.55,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});

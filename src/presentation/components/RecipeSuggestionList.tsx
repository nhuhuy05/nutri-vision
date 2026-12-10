import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';
import {
  RecipeDifficulty,
  RecipeSuggestion,
} from '../../domain/entities/IngredientAnalysis';

const DIFFICULTY_LABEL: Record<RecipeDifficulty, string> = {
  easy: 'Dễ nấu',
  medium: 'Trung bình',
  hard: 'Cầu kỳ',
};

interface RecipeSuggestionListProps {
  recipes: RecipeSuggestion[];
  isRefreshing: boolean;
  canRefresh: boolean;
  onRefreshRecipes: () => void;
}

export function RecipeSuggestionList({
  recipes,
  isRefreshing,
  canRefresh,
  onRefreshRecipes,
}: RecipeSuggestionListProps) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Gợi ý món nấu từ nguyên liệu này</Text>
          <Text style={styles.subtitle}>
            AI đề xuất dựa trên các nguyên liệu bạn đang chọn
          </Text>
        </View>

        <TouchableOpacity
          style={[
            styles.refreshBtn,
            (!canRefresh || isRefreshing) && styles.refreshBtnDisabled,
          ]}
          onPress={onRefreshRecipes}
          disabled={!canRefresh || isRefreshing}
        >
          {isRefreshing ? (
            <ActivityIndicator size="small" color={COLORS.primaryDark} />
          ) : (
            <>
              <Ionicons name="sparkles-outline" size={14} color={COLORS.primaryDark} />
              <Text style={styles.refreshText}>Gợi ý lại</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {recipes.map((recipe) => {
        const isExpanded = !!expandedIds[recipe.id];
        return (
          <View key={recipe.id} style={styles.recipeCard}>
            <View style={styles.recipeTop}>
              <View style={{ flex: 1 }}>
                <Text style={styles.recipeName}>{recipe.name}</Text>
                <Text style={styles.recipeDesc}>{recipe.description}</Text>
              </View>
              <View style={styles.calBadge}>
                <Text style={styles.calBadgeNum}>{recipe.estimatedCalories}</Text>
                <Text style={styles.calBadgeUnit}>kcal</Text>
              </View>
            </View>

            {/* Meta info */}
            <View style={styles.metaRow}>
              <View style={styles.metaChip}>
                <Ionicons name="time-outline" size={13} color={COLORS.textSecondary} />
                <Text style={styles.metaText}>{recipe.cookingTimeMinutes} phút</Text>
              </View>
              <View style={styles.metaChip}>
                <Ionicons
                  name="restaurant-outline"
                  size={13}
                  color={COLORS.textSecondary}
                />
                <Text style={styles.metaText}>
                  {DIFFICULTY_LABEL[recipe.difficulty]}
                </Text>
              </View>
              <Text style={styles.macroText}>
                P {recipe.protein}g • C {recipe.carbs}g • F {recipe.fat}g
              </Text>
            </View>

            {/* Matched & Missing Ingredients */}
            {recipe.matchedIngredients.length > 0 && (
              <View style={styles.chipSection}>
                <Text style={styles.chipLabel}>Đã có:</Text>
                <View style={styles.chipWrap}>
                  {recipe.matchedIngredients.map((item, idx) => (
                    <View key={`m_${idx}`} style={styles.matchedChip}>
                      <Text style={styles.matchedChipText}>✓ {item}</Text>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {recipe.missingIngredients.length > 0 && (
              <View style={styles.chipSection}>
                <Text style={styles.chipLabel}>Cần thêm:</Text>
                <View style={styles.chipWrap}>
                  {recipe.missingIngredients.map((item, idx) => (
                    <View key={`x_${idx}`} style={styles.missingChip}>
                      <Text style={styles.missingChipText}>+ {item}</Text>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {/* Expandable Cooking Steps */}
            {recipe.steps.length > 0 && (
              <View style={styles.stepsWrapper}>
                <TouchableOpacity
                  style={styles.stepsToggle}
                  onPress={() => toggleExpand(recipe.id)}
                >
                  <Text style={styles.stepsToggleText}>
                    {isExpanded
                      ? 'Ẩn cách nấu'
                      : `Xem cách nấu (${recipe.steps.length} bước)`}
                  </Text>
                  <Ionicons
                    name={isExpanded ? 'chevron-up' : 'chevron-down'}
                    size={16}
                    color={COLORS.primaryDark}
                  />
                </TouchableOpacity>

                {isExpanded && (
                  <View style={styles.stepsList}>
                    {recipe.steps.map((step, idx) => (
                      <View key={`s_${idx}`} style={styles.stepRow}>
                        <View style={styles.stepNum}>
                          <Text style={styles.stepNumText}>{idx + 1}</Text>
                        </View>
                        <Text style={styles.stepText}>{step}</Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 20,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.text,
  },
  subtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  refreshBtnDisabled: {
    opacity: 0.5,
  },
  refreshText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  recipeCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  recipeTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  recipeName: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.text,
  },
  recipeDesc: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 3,
    lineHeight: 17,
  },
  calBadge: {
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    alignItems: 'center',
  },
  calBadgeNum: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  calBadgeUnit: {
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.primaryDark,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.background,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  metaText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  macroText: {
    fontSize: 11,
    color: COLORS.textMuted,
    fontWeight: '500',
  },
  chipSection: {
    marginTop: 10,
  },
  chipLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 5,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  matchedChip: {
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  matchedChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.primaryDark,
  },
  missingChip: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  missingChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#B45309',
  },
  stepsWrapper: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  stepsToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stepsToggleText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  stepsList: {
    marginTop: 10,
    gap: 8,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  stepNum: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepNumText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  stepText: {
    flex: 1,
    fontSize: 12,
    color: COLORS.text,
    lineHeight: 18,
  },
});

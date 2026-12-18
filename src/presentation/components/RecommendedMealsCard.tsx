import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { RecommendedFood } from '../../domain/entities/FoodRecommendation';
import type { MealType } from '../../domain/entities/MealType';
import { useAppTheme } from '../theme/colors';

const MEAL_LABELS: Record<MealType, string> = {
  breakfast: 'Bữa sáng',
  lunch: 'Bữa trưa',
  dinner: 'Bữa tối',
  snack: 'Bữa phụ',
};

interface Props {
  meals: RecommendedFood[];
  mealType?: MealType;
  isLoading: boolean;
  hasError: boolean;
  onSelect?: (meal: RecommendedFood) => void;
}

export function RecommendedMealsCard({ meals, mealType, isLoading, hasError, onSelect }: Props) {
  const { colors } = useAppTheme();
  const title = mealType ? `Gợi ý món phù hợp cho ${MEAL_LABELS[mealType].toLowerCase()}` : 'Thực đơn khởi đầu';

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      {isLoading && <ActivityIndicator color={colors.primary} />}
      {!isLoading && meals.length === 0 && (
        <Text style={[styles.details, { color: colors.textSecondary }]}>
          {hasError ? 'Chưa thể tải gợi ý món ăn.' : 'Chưa có món phù hợp với chế độ ăn và lượng calo còn lại.'}
        </Text>
      )}
      {meals.map((meal) => {
        const contents = (
          <>
            <View style={styles.info}>
              {!mealType && <Text style={[styles.mealLabel, { color: colors.primaryDark }]}>{MEAL_LABELS[meal.mealType]}</Text>}
              <Text style={[styles.name, { color: colors.text }]}>{meal.food.name}</Text>
              <Text style={[styles.details, { color: colors.textSecondary }]}>
                {meal.recommendedGrams} g · {meal.adjustedCalories} kcal · {meal.adjustedProtein} g đạm
              </Text>
              <Text style={[styles.details, { color: colors.textSecondary }]}>{meal.reasons.join(' · ')}</Text>
            </View>
            <View style={styles.score}>
              <Text style={[styles.mealLabel, { color: colors.primaryDark }]}>{meal.matchPercent}% phù hợp</Text>
              {onSelect && <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />}
            </View>
          </>
        );
        const rowStyle = [styles.row, { borderTopColor: colors.borderLight }];
        return onSelect ? (
          <TouchableOpacity key={meal.food.id} style={rowStyle} accessibilityRole="button" onPress={() => onSelect(meal)}>
            {contents}
          </TouchableOpacity>
        ) : (
          <View key={meal.food.id} style={rowStyle}>{contents}</View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 10 },
  title: { fontSize: 16, fontWeight: '700' },
  row: { borderTopWidth: 1, paddingTop: 10, flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  info: { flex: 1, gap: 2 },
  name: { fontSize: 14, fontWeight: '700' },
  mealLabel: { fontSize: 12, fontWeight: '700' },
  details: { fontSize: 12 },
  score: { alignItems: 'flex-end', gap: 4 },
});

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export function getCurrentMealType(hour = new Date().getHours()): MealType {
  if (hour < 10) return 'breakfast';
  if (hour < 14) return 'lunch';
  if (hour < 17 || hour >= 22) return 'snack';
  return 'dinner';
}

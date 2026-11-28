import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';
import { RecognitionResult } from '../../domain/entities/RecognitionResult';
import { MealType } from '../../domain/entities/MealType';
import { recognizeDishUseCase } from '../../di/container';
import {
  useIngredientAnalysis,
  useDailySummary,
  useDiary,
} from '../hooks';
import {
  IngredientBreakdownCard,
  RecipeSuggestionList,
} from '../components';
import { useAuthStore, useUIStore } from '../store';
import { notify } from '../utils/notify';

type ScanMode = 'vision' | 'quick';

export function ScanScreen() {
  const [scanMode, setScanMode] = useState<ScanMode>('vision');
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [selectedBase64, setSelectedBase64] = useState<string | null>(null);
  const [selectedMimeType, setSelectedMimeType] = useState<string>('image/jpeg');

  // Quick TFLite dish recognition state
  const [isQuickAnalyzing, setIsQuickAnalyzing] = useState(false);
  const [candidates, setCandidates] = useState<RecognitionResult[]>([]);

  // Save to diary state for Vision mode
  const [selectedMealType, setSelectedMealType] = useState<MealType>('lunch');
  const [isSavingMeal, setIsSavingMeal] = useState(false);

  const { user } = useAuthStore();
  const { selectedDate } = useUIStore();
  const { addMeal } = useDiary(selectedDate);
  const { data: dailySummary } = useDailySummary(
    user?.id || 'guest_user',
    selectedDate
  );

  const dailyCalorieRemaining = dailySummary
    ? Math.max(0, dailySummary.goal.calories - dailySummary.caloriesConsumed)
    : undefined;

  const {
    isAnalyzing: isVisionAnalyzing,
    isRefreshingRecipes,
    analysis,
    ingredients,
    selectedIngredients,
    recipes,
    totals,
    analyzeImage,
    toggleIngredient,
    adjustIngredientGrams,
    refreshRecipes,
    reset: resetVision,
  } = useIngredientAnalysis();

  const handleSwitchMode = (mode: ScanMode) => {
    setScanMode(mode);
    if (selectedImage) {
      if (mode === 'vision' && selectedBase64 && !analysis) {
        runVisionAnalysis(selectedBase64, selectedMimeType);
      } else if (mode === 'quick' && candidates.length === 0) {
        runQuickRecognition(
          selectedImage,
          selectedBase64 ?? undefined,
          selectedMimeType
        );
      }
    }
  };

  const handlePickImage = async (useCamera: boolean) => {
    try {
      const permissionResult = useCamera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permissionResult.granted) {
        notify.warning(
          'Quyền truy cập',
          'Vui lòng cấp quyền để ứng dụng có thể chụp hoặc chọn ảnh món ăn.'
        );
        return;
      }

      const pickerOptions: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'],
        quality: 0.7,
        allowsEditing: true,
        aspect: [4, 3],
        base64: true,
      };

      const result = useCamera
        ? await ImagePicker.launchCameraAsync(pickerOptions)
        : await ImagePicker.launchImageLibraryAsync(pickerOptions);

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        const mimeType = asset.mimeType || 'image/jpeg';
        setSelectedImage(asset.uri);
        setSelectedBase64(asset.base64 ?? null);
        setSelectedMimeType(mimeType);
        setCandidates([]);
        resetVision();

        if (scanMode === 'vision') {
          if (asset.base64) {
            await runVisionAnalysis(asset.base64, mimeType);
          } else {
            notify.error(
              'Lỗi đọc ảnh',
              'Không lấy được dữ liệu ảnh để gửi AI phân tích. Vui lòng thử lại.'
            );
          }
        } else {
          await runQuickRecognition(asset.uri, asset.base64 ?? undefined, mimeType);
        }
      }
    } catch (error) {
      console.error('Pick image error:', error);
      notify.error('Lỗi', 'Không thể mở máy ảnh hoặc thư viện ảnh.');
    }
  };

  const runVisionAnalysis = async (base64: string, mimeType: string) => {
    const res = await analyzeImage(base64, mimeType, dailyCalorieRemaining);
    if (!res.data) {
      notify.error(
        'Lỗi phân tích AI',
        res.error || 'Không thể phân tích nguyên liệu từ ảnh. Vui lòng thử lại.'
      );
    }
  };

  const runQuickRecognition = async (
    uri: string,
    base64?: string,
    mimeType?: string
  ) => {
    setIsQuickAnalyzing(true);
    setCandidates([]);
    try {
      const result = await recognizeDishUseCase.execute(uri, base64, mimeType);
      if (result.success) {
        setCandidates(result.data);
      } else {
        notify.error('Lỗi nhận diện', result.error.message);
      }
    } catch (error) {
      console.error('AI recognition error:', error);
      notify.error('Lỗi nhận diện', 'Không thể nhận diện món ăn. Vui lòng thử lại.');
    } finally {
      setIsQuickAnalyzing(false);
    }
  };

  const handleSaveVisionMeal = async () => {
    if (selectedIngredients.length === 0) {
      notify.warning('Chưa chọn nguyên liệu', 'Hãy chọn ít nhất 1 nguyên liệu để lưu.');
      return;
    }

    setIsSavingMeal(true);
    try {
      const mealName =
        analysis?.dishName ||
        selectedIngredients
          .slice(0, 3)
          .map((i) => i.name)
          .join(', ');

      await addMeal({
        id: 'log_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
        userId: user?.id || 'guest_user',
        date: selectedDate,
        mealType: selectedMealType,
        foodId: 'ai_vision_' + Date.now(),
        foodName: mealName,
        portionMultiplier: 1,
        calories: totals.totalCalories,
        protein: totals.totalProtein,
        carbs: totals.totalCarbs,
        fat: totals.totalFat,
        photoUri: selectedImage || undefined,
        createdAt: new Date().toISOString(),
        synced: false,
      });

      notify.success(
        'Đã lưu nhật ký! 🎉',
        `Đã thêm "${mealName}" (${totals.totalCalories} kcal) vào nhật ký hôm nay.`,
        () => router.replace('/(tabs)/diary')
      );
    } catch (err) {
      console.error('Save vision meal error:', err);
      notify.error('Lỗi', 'Không thể lưu bữa ăn vào nhật ký.');
    } finally {
      setIsSavingMeal(false);
    }
  };

  const handleSelectDish = (candidate: RecognitionResult) => {
    router.push({
      pathname: '/modal/food-review',
      params: {
        foodId: candidate.food.id,
        foodJson: JSON.stringify(candidate.food),
        photoUri: selectedImage || undefined,
      },
    });
  };

  const isBusy = scanMode === 'vision' ? isVisionAnalyzing : isQuickAnalyzing;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Mode Switcher */}
      <View style={styles.modeSwitcher}>
        <TouchableOpacity
          style={[
            styles.modeBtn,
            scanMode === 'vision' && styles.modeBtnActive,
          ]}
          onPress={() => handleSwitchMode('vision')}
        >
          <Ionicons
            name="sparkles"
            size={15}
            color={scanMode === 'vision' ? '#FFFFFF' : COLORS.textSecondary}
          />
          <Text
            style={[
              styles.modeText,
              scanMode === 'vision' && styles.modeTextActive,
            ]}
          >
            Nguyên liệu & Gợi ý món
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.modeBtn,
            scanMode === 'quick' && styles.modeBtnActive,
          ]}
          onPress={() => handleSwitchMode('quick')}
        >
          <Ionicons
            name="flash-outline"
            size={15}
            color={scanMode === 'quick' ? '#FFFFFF' : COLORS.textSecondary}
          />
          <Text
            style={[
              styles.modeText,
              scanMode === 'quick' && styles.modeTextActive,
            ]}
          >
            Nhận diện nhanh
          </Text>
        </TouchableOpacity>
      </View>

      {/* Photo Preview / Capture Area */}
      <View style={styles.previewBox}>
        {selectedImage ? (
          <Image source={{ uri: selectedImage }} style={styles.previewImage} />
        ) : (
          <View style={styles.placeholderContainer}>
            <Ionicons
              name={scanMode === 'vision' ? 'nutrition-outline' : 'fast-food-outline'}
              size={60}
              color={COLORS.textMuted}
            />
            <Text style={styles.placeholderText}>
              {scanMode === 'vision'
                ? 'Chụp ảnh món ăn hoặc nguyên liệu trong bếp để AI tách từng thành phần, tính calo và gợi ý món nấu'
                : 'Chụp ảnh món ăn hoặc chọn từ thư viện để AI nhận diện nhanh'}
            </Text>
          </View>
        )}
      </View>

      {/* Camera Action Buttons */}
      <View style={styles.btnRow}>
        <TouchableOpacity
          style={[styles.cameraBtn, styles.primaryCameraBtn]}
          onPress={() => handlePickImage(true)}
          disabled={isBusy}
        >
          <Ionicons name="camera" size={20} color="#FFFFFF" />
          <Text style={styles.btnTextLight}>Chụp ảnh</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.cameraBtn, styles.secondaryCameraBtn]}
          onPress={() => handlePickImage(false)}
          disabled={isBusy}
        >
          <Ionicons name="images-outline" size={20} color={COLORS.text} />
          <Text style={styles.btnTextDark}>Chọn từ máy</Text>
        </TouchableOpacity>
      </View>

      {/* AI Analyzing Indicator */}
      {isBusy && (
        <View style={styles.analyzingBox}>
          <ActivityIndicator size="small" color={COLORS.primary} />
          <Text style={styles.analyzingText}>
            {scanMode === 'vision'
              ? 'Gemini Vision AI đang tách nguyên liệu, tính calo & gợi ý món nấu...'
              : 'Gemini Vision AI đang nhận diện nhanh món ăn...'}
          </Text>
        </View>
      )}

      {/* VISION MODE RESULTS */}
      {scanMode === 'vision' && analysis && !isVisionAnalyzing && (
        <View>
          {analysis.source === 'demo_fallback' && (
            <View style={styles.demoBanner}>
              <Ionicons
                name="information-circle-outline"
                size={18}
                color="#B45309"
              />
              <Text style={styles.demoBannerText}>
                Đang chạy chế độ Demo. Thêm EXPO_PUBLIC_GEMINI_API_KEY vào file .env để phân tích ảnh thật bằng Gemini Vision.
              </Text>
            </View>
          )}

          <IngredientBreakdownCard
            dishName={analysis.dishName}
            summary={analysis.summary}
            inputType={analysis.inputType}
            ingredients={ingredients}
            totals={totals}
            selectedMealType={selectedMealType}
            isSaving={isSavingMeal}
            onSelectMealType={setSelectedMealType}
            onToggleIngredient={toggleIngredient}
            onAdjustGrams={adjustIngredientGrams}
            onSaveToDiary={handleSaveVisionMeal}
          />

          <RecipeSuggestionList
            recipes={recipes}
            isRefreshing={isRefreshingRecipes}
            canRefresh={selectedIngredients.length > 0}
            onRefreshRecipes={() => refreshRecipes(dailyCalorieRemaining)}
          />
        </View>
      )}

      {/* QUICK TFLITE MODE RESULTS */}
      {scanMode === 'quick' && candidates.length > 0 && !isQuickAnalyzing && (
        <View style={styles.resultsContainer}>
          <Text style={styles.resultTitle}>
            Kết quả đề xuất ({candidates.length} món phù hợp)
          </Text>
          <Text style={styles.resultSubtitle}>
            Chọn món ăn chính xác để xác nhận khẩu phần và dinh dưỡng:
          </Text>

          {candidates.map((cand, idx) => (
            <TouchableOpacity
              key={cand.food.id}
              style={styles.candidateCard}
              onPress={() => handleSelectDish(cand)}
            >
              <View style={styles.candidateHeader}>
                <View style={{ flex: 1 }}>
                  <View style={styles.nameRow}>
                    <Text style={styles.dishName}>{cand.food.name}</Text>
                    {idx === 0 && (
                      <View style={styles.bestMatchBadge}>
                        <Text style={styles.bestMatchText}>Khớp nhất</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.dishMeta}>
                    {cand.food.category} • Đơn vị: {cand.food.servingUnit}
                  </Text>
                </View>

                <View style={styles.confidenceBadge}>
                  <Text style={styles.confidenceText}>
                    {Math.round(cand.confidence * 100)}%
                  </Text>
                </View>
              </View>

              <View style={styles.macroPillRow}>
                <Text style={styles.macroPill}>🔥 {cand.food.calories} kcal</Text>
                <Text style={styles.macroPill}>🥩 {cand.food.protein}g đạm</Text>
                <Text style={styles.macroPill}>🍚 {cand.food.carbs}g tinh bột</Text>
                <Text style={styles.macroPill}>🥑 {cand.food.fat}g béo</Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: 16,
    paddingBottom: 110,
  },
  modeSwitcher: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 4,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 4,
  },
  modeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 9,
    gap: 6,
  },
  modeBtnActive: {
    backgroundColor: COLORS.primary,
  },
  modeText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  modeTextActive: {
    color: '#FFFFFF',
  },
  previewBox: {
    height: 220,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  previewImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  placeholderContainer: {
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  placeholderText: {
    marginTop: 10,
    fontSize: 13,
    color: COLORS.textMuted,
    textAlign: 'center',
    lineHeight: 19,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 14,
  },
  cameraBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    gap: 8,
  },
  primaryCameraBtn: {
    backgroundColor: COLORS.primary,
  },
  secondaryCameraBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  btnTextLight: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  btnTextDark: {
    color: COLORS.text,
    fontWeight: '600',
    fontSize: 14,
  },
  analyzingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ECFDF5',
    padding: 12,
    borderRadius: 10,
    marginTop: 16,
    gap: 8,
  },
  analyzingText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.primaryDark,
    fontWeight: '500',
  },
  demoBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 10,
    padding: 10,
    marginTop: 14,
  },
  demoBannerText: {
    flex: 1,
    fontSize: 12,
    color: '#92400E',
    lineHeight: 17,
  },
  resultsContainer: {
    marginTop: 20,
  },
  resultTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.text,
  },
  resultSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
    marginBottom: 12,
  },
  candidateCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  candidateHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dishName: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.text,
  },
  bestMatchBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  bestMatchText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#D97706',
  },
  dishMeta: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  confidenceBadge: {
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  confidenceText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  macroPillRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
    flexWrap: 'wrap',
  },
  macroPill: {
    fontSize: 11,
    color: COLORS.textSecondary,
    backgroundColor: COLORS.background,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
});

export default ScanScreen;

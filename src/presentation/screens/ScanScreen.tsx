import React, { useState, useEffect, useMemo, useCallback } from 'react';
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme, AppColors } from '../theme';
import { RecognitionResult } from '../../domain/entities/RecognitionResult';
import { MealType } from '../../domain/entities/MealType';
import { GUEST_USER_ID } from '../../domain/constants/defaultGoals';
import { NutritionCalculator } from '../../domain/services/NutritionCalculator';
import { useRecognize } from '../hooks/useRecognize';
import { useDiary } from '../hooks/useDiary';
import { useDailySummary } from '../hooks/useDailySummary';
import { useIngredientAnalysis } from '../hooks/useIngredientAnalysis';
import { useAuthStore, useUIStore } from '../store';
import { ScanOverlay } from '../components/ScanOverlay';
import { IngredientBreakdownCard } from '../components/IngredientBreakdownCard';
import { RecipeSuggestionList } from '../components/RecipeSuggestionList';
import { networkInfo } from '../../di/container';
import { notify } from '../utils/notify';

type ScanMode = 'vision' | 'quick';

export function ScanScreen() {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useAppTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [scanMode, setScanMode] = useState<ScanMode>('vision');
  const [selectedBase64, setSelectedBase64] = useState<string | null>(null);
  const [selectedMimeType, setSelectedMimeType] = useState<string>('image/jpeg');
  const [selectedMealType, setSelectedMealType] = useState<MealType>('lunch');
  const [isSavingMeal, setIsSavingMeal] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(true);

  const { user } = useAuthStore();
  const { selectedDate } = useUIStore();
  const { addMeal } = useDiary(selectedDate);
  const { data: dailySummary } = useDailySummary(
    user?.id || GUEST_USER_ID,
    selectedDate
  );

  const dailyCalorieRemaining = dailySummary
    ? Math.max(0, dailySummary.goal.calories - dailySummary.caloriesConsumed)
    : undefined;

  const {
    selectedImage,
    setSelectedImage,
    isRecognizing,
    candidates,
    error: quickError,
    recognize,
    reset: resetQuick,
  } = useRecognize();

  const {
    isAnalyzing: isVisionAnalyzing,
    isRefreshingRecipes,
    analysis,
    ingredients,
    selectedIngredients,
    recipes,
    totals,
    error: visionError,
    analyzeImage,
    toggleIngredient,
    adjustIngredientGrams,
    refreshRecipes,
    reset: resetVision,
  } = useIngredientAnalysis();

  useEffect(() => {
    networkInfo.isConnected().then(setIsOnline).catch(() => setIsOnline(false));
  }, []);

  const runVisionAnalysis = useCallback(
    async (base64: string, mimeType: string) => {
      const res = await analyzeImage(base64, mimeType, dailyCalorieRemaining);
      if (!res.data) {
        notify.error(
          'Lỗi phân tích AI',
          res.error || 'Không thể phân tích nguyên liệu từ ảnh. Vui lòng thử lại.'
        );
      }
    },
    [analyzeImage, dailyCalorieRemaining]
  );

  const handleResetAll = useCallback(() => {
    resetQuick();
    resetVision();
    setSelectedBase64(null);
  }, [resetQuick, resetVision]);

  const handleSwitchMode = useCallback(
    (mode: ScanMode) => {
      setScanMode(mode);
      if (selectedImage) {
        if (mode === 'vision' && selectedBase64 && !analysis) {
          runVisionAnalysis(selectedBase64, selectedMimeType);
        } else if (mode === 'quick' && candidates.length === 0) {
          const imagePayload = selectedBase64
            ? `data:${selectedMimeType};base64,${selectedBase64}`
            : selectedImage;
          recognize(imagePayload);
        }
      }
    },
    [
      selectedImage,
      selectedBase64,
      selectedMimeType,
      analysis,
      candidates.length,
      runVisionAnalysis,
      recognize,
    ]
  );

  const handlePickImage = useCallback(
    async (useCamera: boolean) => {
      try {
        const permissionResult = useCamera
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();

        if (!permissionResult.granted) {
          notify.warning(
            'Quyền truy cập',
            'Vui lòng cấp quyền truy cập để ứng dụng có thể chụp hoặc chọn ảnh món ăn.'
          );
          return;
        }

        const pickerOptions: ImagePicker.ImagePickerOptions = {
          mediaTypes: ['images'],
          quality: 0.85,
          allowsEditing: true,
          aspect: [1, 1],
          base64: true,
        };

        const result = useCamera
          ? await ImagePicker.launchCameraAsync(pickerOptions)
          : await ImagePicker.launchImageLibraryAsync(pickerOptions);

        if (!result.canceled && result.assets && result.assets.length > 0) {
          const asset = result.assets[0];
          const mimeType = asset.mimeType || 'image/jpeg';
          resetQuick();
          resetVision();
          setSelectedImage(asset.uri);
          setSelectedBase64(asset.base64 ?? null);
          setSelectedMimeType(mimeType);
          if (scanMode === 'vision' && asset.base64) {
            await runVisionAnalysis(asset.base64, mimeType);
          } else {
            if (scanMode === 'vision') setScanMode('quick');
            await recognize(asset.uri);
          }
        }
      } catch (err) {
        console.error('Pick image error:', err);
        notify.error('Lỗi', 'Không thể mở máy ảnh hoặc thư viện ảnh.');
      }
    },
    [
      scanMode,
      resetQuick,
      resetVision,
      setSelectedImage,
      runVisionAnalysis,
      recognize,
    ]
  );

  const handleSaveVisionMeal = useCallback(async () => {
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
        userId: user?.id || GUEST_USER_ID,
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

      notify.toast(
        `Đã thêm "${mealName}" (${totals.totalCalories} kcal) vào nhật ký`,
        'success'
      );
      router.replace('/(tabs)/diary');
    } catch (err) {
      console.error('Save vision meal error:', err);
      notify.error('Lỗi', 'Không thể lưu bữa ăn vào nhật ký.');
    } finally {
      setIsSavingMeal(false);
    }
  }, [
    selectedIngredients,
    analysis,
    addMeal,
    user,
    selectedDate,
    selectedMealType,
    totals,
    selectedImage,
  ]);

  const handleSelectDish = useCallback(
    (candidate: RecognitionResult) => {
      const scaledGrams = Math.max(
        Math.round((candidate.food.servingWeightGrams || 100) * (candidate.suggestedPortion || 1)),
        1
      );
      router.push({
        pathname: '/modal/food-review',
        params: {
          foodId: candidate.food.id,
          photoUri: selectedImage || undefined,
          suggestedGrams: String(scaledGrams),
          foodJson: JSON.stringify(candidate.food),
        },
      });
    },
    [selectedImage]
  );

  const handleManualEntry = useCallback(() => {
    router.push('/modal/manual-entry');
  }, []);

  const isBusy = scanMode === 'vision' ? isVisionAnalyzing : isRecognizing;
  const activeError = scanMode === 'vision' ? visionError : quickError;
  const bestCandidate = candidates.length > 0 ? candidates[0] : null;
  const alternativeCandidates = candidates.length > 1 ? candidates.slice(1) : [];
  const isOfflineForced = process.env.EXPO_PUBLIC_AI_MODE?.trim() === 'offline_only';
  const isCloudActive = bestCandidate
    ? bestCandidate.engineUsed === 'gemini_cloud'
    : !isOfflineForced && isOnline;
  const bestScaledGrams = bestCandidate
    ? Math.max(
        Math.round((bestCandidate.food.servingWeightGrams || 100) * (bestCandidate.suggestedPortion || 1)),
        1
      )
    : 0;
  const bestMacros = bestCandidate
    ? NutritionCalculator.calculateFromFood(bestCandidate.food, bestCandidate.suggestedPortion || 1)
    : null;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        { paddingTop: Math.max(insets.top, 16) },
      ]}
      showsVerticalScrollIndicator={false}
    >
      {/* 1. Header with Title & Engine status */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Quét món AI</Text>
          <Text style={styles.headerSubtitle}>
            Tách nguyên liệu, tính calo & gợi ý món nấu
          </Text>
        </View>

        <View style={styles.engineBadge}>
          <View
            style={[
              styles.engineDot,
              { backgroundColor: isCloudActive ? colors.neonMint : colors.offline },
            ]}
          />
          <Text style={styles.engineText}>
            {isCloudActive ? 'AI Cloud' : 'AI Offline'}
          </Text>
        </View>
      </View>

      {/* 1.5 Mode Switcher */}
      <View style={styles.modeSwitcher}>
        <TouchableOpacity
          style={[styles.modeBtn, scanMode === 'vision' && styles.modeBtnActive]}
          onPress={() => handleSwitchMode('vision')}
          activeOpacity={0.8}
        >
          <Ionicons
            name="sparkles"
            size={15}
            color={scanMode === 'vision' ? '#FFFFFF' : colors.textSecondary}
          />
          <Text
            style={[styles.modeText, scanMode === 'vision' && styles.modeTextActive]}
          >
            Nguyên liệu & Gợi ý món
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.modeBtn, scanMode === 'quick' && styles.modeBtnActive]}
          onPress={() => handleSwitchMode('quick')}
          activeOpacity={0.8}
        >
          <Ionicons
            name="flash-outline"
            size={15}
            color={scanMode === 'quick' ? '#FFFFFF' : colors.textSecondary}
          />
          <Text
            style={[styles.modeText, scanMode === 'quick' && styles.modeTextActive]}
          >
            Nhận diện nhanh
          </Text>
        </TouchableOpacity>
      </View>

      {/* 2. Main Camera / Image Viewport */}
      <View style={styles.viewportContainer}>
        {selectedImage ? (
          <View style={styles.previewWrapper}>
            <Image source={{ uri: selectedImage }} style={styles.previewImage} />

            <ScanOverlay
              isAnalyzing={isBusy}
              hintText={
                isBusy
                  ? scanMode === 'vision'
                    ? 'AI đang tách nguyên liệu & gợi ý món...'
                    : 'AI đang phân tích bức ảnh...'
                  : 'Chạm vào kết quả bên dưới để tùy chỉnh'
              }
            />

            <TouchableOpacity
              style={styles.retakeFloatingBtn}
              onPress={handleResetAll}
              activeOpacity={0.8}
              accessibilityLabel="Chụp lại ảnh"
            >
              <Ionicons name="refresh" size={18} color="#FFFFFF" />
              <Text style={styles.retakeFloatingText}>Chụp lại</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.viewfinderBox}>
            <ScanOverlay
              isAnalyzing={false}
              hintText={
                scanMode === 'vision'
                  ? 'Chụp món ăn hoặc nguyên liệu bếp để AI tách thành phần & gợi ý món nấu'
                  : 'Đặt món ăn vào chính giữa khung ngắm'
              }
            />
          </View>
        )}
      </View>

      {/* 3. Control Panel (Visible when no image selected) */}
      {!selectedImage && (
        <View style={styles.controlsSection}>
          <View style={styles.controlBar}>
            <TouchableOpacity
              style={styles.controlSecondaryBtn}
              onPress={() => handlePickImage(false)}
              activeOpacity={0.7}
              accessibilityLabel="Chọn ảnh từ thư viện"
            >
              <View style={styles.iconCircle}>
                <Ionicons name="images-outline" size={22} color={colors.text} />
              </View>
              <Text style={styles.controlSecondaryText}>Thư viện</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.shutterOuterRing}
              onPress={() => handlePickImage(true)}
              activeOpacity={0.85}
              accessibilityLabel="Chụp ảnh món ăn"
            >
              <View style={styles.shutterInnerCircle}>
                <Ionicons name="camera" size={30} color="#FFFFFF" />
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.controlSecondaryBtn}
              onPress={handleManualEntry}
              activeOpacity={0.7}
              accessibilityLabel="Nhập món thủ công"
            >
              <View style={styles.iconCircle}>
                <Ionicons name="create-outline" size={22} color={colors.text} />
              </View>
              <Text style={styles.controlSecondaryText}>Nhập tay</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.tipBox}>
            <Ionicons name="bulb-outline" size={16} color={colors.primary} />
            <Text style={styles.tipText}>
              Chụp ảnh từ trên xuống góc 45° đủ sáng để AI nhận diện nguyên liệu và ước lượng calo chính xác nhất.
            </Text>
          </View>
        </View>
      )}

      {/* 4. Analyzing Feedback Card */}
      {isBusy && (
        <View style={styles.analyzingCard}>
          <ActivityIndicator size="small" color={colors.primary} />
          <View style={styles.analyzingTextBox}>
            <Text style={styles.analyzingTitle}>
              {scanMode === 'vision'
                ? 'Đang tách nguyên liệu & gợi ý món nấu...'
                : 'Đang phân tích hình ảnh...'}
            </Text>
            <Text style={styles.analyzingDesc}>
              {scanMode === 'vision'
                ? 'Gemini Vision AI đang ước lượng calo từng thành phần và tìm công thức phù hợp.'
                : 'Hệ thống đang đối soát với thư viện món Việt và tính toán dinh dưỡng.'}
            </Text>
          </View>
        </View>
      )}

      {/* 5. Error Message Display */}
      {activeError && !isBusy && (
        <View style={styles.errorCard}>
          <Ionicons name="alert-circle-outline" size={22} color={colors.danger} />
          <View style={styles.errorTextBox}>
            <Text style={styles.errorTitle}>Không thể phân tích</Text>
            <Text style={styles.errorDesc}>{activeError}</Text>
          </View>
          <TouchableOpacity style={styles.errorRetryBtn} onPress={handleResetAll}>
            <Text style={styles.errorRetryText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* 6A. VISION MODE RESULTS: Ingredients + Calories + Recipe Suggestions */}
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

      {/* 6B. QUICK MODE RESULTS: Dish Candidates */}
      {scanMode === 'quick' && !isRecognizing && candidates.length > 0 && (
        <View style={styles.resultsContainer}>
          <View style={styles.resultsHeader}>
            <Text style={styles.resultsTitle}>Kết quả đề xuất</Text>
            <Text style={styles.resultsBadge}>
              {candidates.length} món phù hợp
            </Text>
          </View>

          {bestCandidate && (
            <TouchableOpacity
              style={styles.bestMatchCard}
              onPress={() => handleSelectDish(bestCandidate)}
              activeOpacity={0.85}
            >
              <View style={styles.bestMatchHeader}>
                <View style={styles.bestMatchTitleGroup}>
                  <View style={styles.bestTag}>
                    <Ionicons name="star" size={12} color="#D97706" />
                    <Text style={styles.bestTagText}>Khớp nhất</Text>
                  </View>
                  <Text style={styles.dishName}>{bestCandidate.food.name}</Text>
                  <Text style={styles.dishMeta}>
                    {bestCandidate.food.category} • Khẩu phần:{' '}
                    {bestScaledGrams}g / {bestCandidate.food.servingUnit}
                  </Text>
                </View>

                <View style={styles.confidenceBadge}>
                  <Text style={styles.confidenceNumber}>
                    {Math.round(bestCandidate.confidence * 100)}%
                  </Text>
                  <Text style={styles.confidenceLabel}>độ tin cậy</Text>
                </View>
              </View>

              <View style={styles.macroGrid}>
                <View style={styles.macroItem}>
                  <Text style={styles.macroEmoji}>🔥</Text>
                  <Text style={styles.macroValue}>
                    {bestMacros?.calories ?? bestCandidate.food.calories}
                  </Text>
                  <Text style={styles.macroLabel}>kcal</Text>
                </View>

                <View style={styles.macroDivider} />

                <View style={styles.macroItem}>
                  <Text style={styles.macroEmoji}>🥩</Text>
                  <Text style={styles.macroValue}>
                    {bestMacros?.protein ?? bestCandidate.food.protein}g
                  </Text>
                  <Text style={styles.macroLabel}>đạm</Text>
                </View>

                <View style={styles.macroDivider} />

                <View style={styles.macroItem}>
                  <Text style={styles.macroEmoji}>🍚</Text>
                  <Text style={styles.macroValue}>
                    {bestMacros?.carbs ?? bestCandidate.food.carbs}g
                  </Text>
                  <Text style={styles.macroLabel}>tinh bột</Text>
                </View>

                <View style={styles.macroDivider} />

                <View style={styles.macroItem}>
                  <Text style={styles.macroEmoji}>🥑</Text>
                  <Text style={styles.macroValue}>
                    {bestMacros?.fat ?? bestCandidate.food.fat}g
                  </Text>
                  <Text style={styles.macroLabel}>chất béo</Text>
                </View>
              </View>

              <View style={styles.confirmBtn}>
                <Text style={styles.confirmBtnText}>Xác nhận & Tùy chỉnh</Text>
                <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
              </View>
            </TouchableOpacity>
          )}

          {alternativeCandidates.length > 0 && (
            <View style={styles.alternativesSection}>
              <Text style={styles.alternativesTitle}>
                Các gợi ý tương tự khác:
              </Text>

              {alternativeCandidates.map((candidate) => {
                const altMacros = NutritionCalculator.calculateFromFood(
                  candidate.food,
                  candidate.suggestedPortion || 1
                );
                return (
                <TouchableOpacity
                  key={candidate.food.id}
                  style={styles.altCard}
                  onPress={() => handleSelectDish(candidate)}
                  activeOpacity={0.7}
                >
                  <View style={styles.altLeft}>
                    <Text style={styles.altName}>{candidate.food.name}</Text>
                    <Text style={styles.altMeta}>
                      {candidate.food.category} • {altMacros.calories} kcal •{' '}
                      {candidate.food.servingUnit}
                    </Text>
                  </View>

                  <View style={styles.altRight}>
                    <View style={styles.altConfidenceBadge}>
                      <Text style={styles.altConfidenceText}>
                        {Math.round(candidate.confidence * 100)}%
                      </Text>
                    </View>
                    <Ionicons
                      name="chevron-forward"
                      size={18}
                      color={colors.textMuted}
                    />
                  </View>
                </TouchableOpacity>
                );
              })}
            </View>
          )}

          <View style={styles.fallbackBox}>
            <Text style={styles.fallbackText}>Chưa đúng món bạn đang ăn?</Text>
            <TouchableOpacity
              style={styles.manualEntryBtn}
              onPress={handleManualEntry}
              activeOpacity={0.7}
            >
              <Ionicons name="search" size={16} color={colors.primary} />
              <Text style={styles.manualEntryText}>
                Tìm kiếm hoặc Nhập thủ công
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </ScrollView>
  );
}

const createStyles = (colors: AppColors, isDark: boolean) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      padding: 16,
      paddingBottom: 120,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 12,
    },
    headerTitle: {
      fontSize: 22,
      fontWeight: '800',
      color: colors.text,
      letterSpacing: -0.5,
    },
    headerSubtitle: {
      fontSize: 13,
      color: colors.textSecondary,
      marginTop: 2,
    },
    engineBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: isDark ? colors.cardElevated : colors.primaryLight,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 12,
      gap: 6,
    },
    engineDot: {
      width: 7,
      height: 7,
      borderRadius: 4,
    },
    engineText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.primary,
    },
    modeSwitcher: {
      flexDirection: 'row',
      backgroundColor: colors.card,
      borderRadius: 12,
      padding: 4,
      marginBottom: 14,
      borderWidth: 1,
      borderColor: colors.border,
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
      backgroundColor: colors.primary,
    },
    modeText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    modeTextActive: {
      color: '#FFFFFF',
    },
    viewportContainer: {
      width: '100%',
      aspectRatio: 4 / 3,
      borderRadius: 20,
      overflow: 'hidden',
      backgroundColor: '#0F172A',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.15,
      shadowRadius: 12,
      elevation: 6,
    },
    viewfinderBox: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: '#0A0F1D',
    },
    previewWrapper: {
      width: '100%',
      height: '100%',
      position: 'relative',
    },
    previewImage: {
      width: '100%',
      height: '100%',
      resizeMode: 'cover',
    },
    retakeFloatingBtn: {
      position: 'absolute',
      top: 14,
      right: 14,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: 'rgba(15, 23, 42, 0.75)',
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 20,
      gap: 6,
      zIndex: 20,
    },
    retakeFloatingText: {
      color: '#FFFFFF',
      fontSize: 12,
      fontWeight: '600',
    },
    controlsSection: {
      marginTop: 18,
    },
    controlBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-around',
      paddingVertical: 8,
    },
    controlSecondaryBtn: {
      alignItems: 'center',
      justifyContent: 'center',
      minWidth: 72,
    },
    iconCircle: {
      width: 50,
      height: 50,
      borderRadius: 25,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 6,
    },
    controlSecondaryText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.text,
    },
    shutterOuterRing: {
      width: 76,
      height: 76,
      borderRadius: 38,
      borderWidth: 4,
      borderColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'transparent',
      shadowColor: colors.primary,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.35,
      shadowRadius: 10,
      elevation: 6,
    },
    shutterInnerCircle: {
      width: 60,
      height: 60,
      borderRadius: 30,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    tipBox: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.borderLight,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: 14,
      marginTop: 16,
      gap: 10,
    },
    tipText: {
      flex: 1,
      fontSize: 12,
      color: colors.textSecondary,
      lineHeight: 17,
    },
    analyzingCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.card,
      borderWidth: 1.5,
      borderColor: colors.primary,
      padding: 14,
      borderRadius: 16,
      marginTop: 18,
      gap: 12,
    },
    analyzingTextBox: {
      flex: 1,
    },
    analyzingTitle: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.text,
    },
    analyzingDesc: {
      fontSize: 12,
      color: colors.textMuted,
      marginTop: 2,
    },
    demoBanner: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
      backgroundColor: '#FFFBEB',
      borderWidth: 1,
      borderColor: '#FDE68A',
      borderRadius: 12,
      padding: 10,
      marginTop: 14,
    },
    demoBannerText: {
      flex: 1,
      fontSize: 12,
      color: '#92400E',
      lineHeight: 17,
    },
    errorCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: isDark ? 'rgba(239, 68, 68, 0.15)' : '#FEF2F2',
      borderWidth: 1,
      borderColor: colors.danger,
      padding: 14,
      borderRadius: 16,
      marginTop: 18,
      gap: 10,
    },
    errorTextBox: {
      flex: 1,
    },
    errorTitle: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.danger,
    },
    errorDesc: {
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 2,
    },
    errorRetryBtn: {
      backgroundColor: colors.danger,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 8,
    },
    errorRetryText: {
      color: '#FFFFFF',
      fontSize: 12,
      fontWeight: '600',
    },
    resultsContainer: {
      marginTop: 20,
    },
    resultsHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 12,
    },
    resultsTitle: {
      fontSize: 17,
      fontWeight: '800',
      color: colors.text,
    },
    resultsBadge: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.primary,
    },
    bestMatchCard: {
      backgroundColor: colors.card,
      borderRadius: 20,
      padding: 18,
      borderWidth: 2,
      borderColor: colors.neonMint,
      shadowColor: colors.neonMint,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.2,
      shadowRadius: 12,
      elevation: 5,
    },
    bestMatchHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
    },
    bestMatchTitleGroup: {
      flex: 1,
      paddingRight: 8,
    },
    bestTag: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      backgroundColor: '#FEF3C7',
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
      gap: 4,
      marginBottom: 6,
    },
    bestTagText: {
      fontSize: 11,
      fontWeight: '700',
      color: '#D97706',
    },
    dishName: {
      fontSize: 20,
      fontWeight: '800',
      color: colors.text,
      lineHeight: 26,
    },
    dishMeta: {
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 4,
    },
    confidenceBadge: {
      backgroundColor: colors.primaryLight,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 12,
      alignItems: 'center',
    },
    confidenceNumber: {
      fontSize: 16,
      fontWeight: '800',
      color: colors.primary,
    },
    confidenceLabel: {
      fontSize: 9,
      fontWeight: '600',
      color: colors.primary,
      marginTop: -2,
    },
    macroGrid: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: isDark ? colors.cardElevated : colors.borderLight,
      borderRadius: 14,
      paddingVertical: 10,
      paddingHorizontal: 12,
      marginTop: 14,
    },
    macroItem: {
      alignItems: 'center',
      flex: 1,
    },
    macroEmoji: {
      fontSize: 13,
      marginBottom: 2,
    },
    macroValue: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.text,
    },
    macroLabel: {
      fontSize: 10,
      color: colors.textMuted,
      marginTop: 1,
    },
    macroDivider: {
      width: 1,
      height: 24,
      backgroundColor: colors.border,
    },
    confirmBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
      paddingVertical: 12,
      borderRadius: 12,
      marginTop: 14,
      gap: 6,
    },
    confirmBtnText: {
      color: '#FFFFFF',
      fontSize: 14,
      fontWeight: '700',
    },
    alternativesSection: {
      marginTop: 18,
    },
    alternativesTitle: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.textSecondary,
      marginBottom: 8,
    },
    altCard: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.card,
      borderRadius: 14,
      padding: 12,
      marginBottom: 8,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    altLeft: {
      flex: 1,
      paddingRight: 8,
    },
    altName: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.text,
    },
    altMeta: {
      fontSize: 11,
      color: colors.textMuted,
      marginTop: 2,
    },
    altRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    altConfidenceBadge: {
      backgroundColor: isDark ? colors.cardElevated : colors.borderLight,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 8,
    },
    altConfidenceText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    fallbackBox: {
      alignItems: 'center',
      marginTop: 16,
      paddingVertical: 8,
    },
    fallbackText: {
      fontSize: 13,
      color: colors.textMuted,
      marginBottom: 8,
    },
    manualEntryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 20,
      gap: 8,
    },
    manualEntryText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.primary,
    },
  });

export default ScanScreen;

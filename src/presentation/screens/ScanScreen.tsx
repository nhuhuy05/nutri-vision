import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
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
import { useAuthStore, useSyncStore, useUIStore } from '../store';
import { ScanOverlay } from '../components/ScanOverlay';
import { IngredientBreakdownCard } from '../components/IngredientBreakdownCard';
import { RecipeSuggestionList } from '../components/RecipeSuggestionList';
import { notify } from '../utils/notify';

type ScanMode = 'vision' | 'quick';

interface SelectedVisionPhoto {
  id: string;
  uri: string;
  base64?: string;
  mimeType: string;
}

const MAX_VISION_PHOTOS = 6;

export function ScanScreen() {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useAppTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const isOfflineForced = process.env.EXPO_PUBLIC_AI_MODE?.trim() === 'offline_only';
  const [scanMode, setScanMode] = useState<ScanMode>('vision');
  const [visionPhotos, setVisionPhotos] = useState<SelectedVisionPhoto[]>([]);
  const [activePhotoIndex, setActivePhotoIndex] = useState<number>(0);
  const [hasAnalyzedCurrentBatch, setHasAnalyzedCurrentBatch] = useState<boolean>(false);
  const [selectedMealType, setSelectedMealType] = useState<MealType>('lunch');
  const [isSavingMeal, setIsSavingMeal] = useState(false);
  const isPickingRef = useRef(false);

  const { user } = useAuthStore();
  const isOnline = useSyncStore((s) => s.isOnline);
  const checkOnlineStatus = useSyncStore((s) => s.checkOnlineStatus);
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
    selectedImage: quickImage,
    setSelectedImage: setQuickImage,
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
    quickAddChoices,
    analyzeImages,
    toggleIngredient,
    adjustIngredientGrams,
    addQuickIngredient,
    refreshRecipes,
    reset: resetVision,
  } = useIngredientAnalysis();

  useEffect(() => {
    void checkOnlineStatus();
  }, [checkOnlineStatus]);

  const runMultiVisionAnalysis = useCallback(
    async (photosToAnalyze: SelectedVisionPhoto[]) => {
      if (photosToAnalyze.length === 0) return;
      await checkOnlineStatus();

      const res = await analyzeImages(
        photosToAnalyze.map((p) => ({
          uri: p.uri,
          base64: p.base64,
          mimeType: p.mimeType,
        })),
        dailyCalorieRemaining
      );
      setHasAnalyzedCurrentBatch(true);

      if (!res.data) {
        notify.error(
          'Không thể phân tích ảnh',
          res.error || 'Vui lòng chụp rõ hơn hoặc thử lại.'
        );
      }
    },
    [analyzeImages, dailyCalorieRemaining, checkOnlineStatus]
  );

  const handleResetAll = useCallback(() => {
    resetQuick();
    resetVision();
    setVisionPhotos([]);
    setActivePhotoIndex(0);
    setHasAnalyzedCurrentBatch(false);
  }, [resetQuick, resetVision]);

  const handleRemoveVisionPhoto = useCallback(
    (id: string) => {
      setVisionPhotos((prev) => {
        const next = prev.filter((item) => item.id !== id);
        if (next.length === 0) {
          resetVision();
          setHasAnalyzedCurrentBatch(false);
          setActivePhotoIndex(0);
        } else {
          setHasAnalyzedCurrentBatch(false);
          setActivePhotoIndex((curr) => Math.min(curr, next.length - 1));
        }
        return next;
      });
    },
    [resetVision]
  );

  const handleSwitchMode = useCallback(
    (mode: ScanMode) => {
      if (mode === scanMode) return;
      setScanMode(mode);

      if (mode === 'quick' && !quickImage && visionPhotos.length > 0 && !isRecognizing) {
        const firstUri = visionPhotos[0].uri;
        setQuickImage(firstUri);
        void recognize(firstUri);
      } else if (mode === 'vision' && visionPhotos.length === 0 && quickImage) {
        const imported: SelectedVisionPhoto = {
          id: `photo_${Date.now()}`,
          uri: quickImage,
          mimeType: 'image/jpeg',
        };
        setVisionPhotos([imported]);
        setActivePhotoIndex(0);
        setHasAnalyzedCurrentBatch(false);
      }
    },
    [scanMode, quickImage, visionPhotos, isRecognizing, setQuickImage, recognize]
  );

  const handlePickImage = useCallback(
    async (useCamera: boolean) => {
      if (isPickingRef.current) return;
      isPickingRef.current = true;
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

        if (scanMode === 'vision') {
          const remainingSlots = MAX_VISION_PHOTOS - visionPhotos.length;
          if (remainingSlots <= 0) {
            notify.info(
              'Đã đạt giới hạn ảnh',
              `Mỗi lượt phân tích tối đa ${MAX_VISION_PHOTOS} ảnh. Hãy xóa bớt ảnh cũ nếu muốn thêm ảnh mới.`
            );
            return;
          }

          const pickerOptions: ImagePicker.ImagePickerOptions = useCamera
            ? {
                mediaTypes: ['images'],
                quality: 0.8,
              }
            : {
                mediaTypes: ['images'],
                allowsMultipleSelection: true,
                selectionLimit: remainingSlots,
                quality: 0.8,
              };

          const result = useCamera
            ? await ImagePicker.launchCameraAsync(pickerOptions)
            : await ImagePicker.launchImageLibraryAsync(pickerOptions);

          if (!result.canceled && result.assets && result.assets.length > 0) {
            const added: SelectedVisionPhoto[] = result.assets
              .slice(0, remainingSlots)
              .map((asset, idx) => ({
                id: `photo_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
                uri: asset.uri,
                base64: asset.base64 ?? undefined,
                mimeType: asset.mimeType || 'image/jpeg',
              }));

            setVisionPhotos((prev) => {
              const merged = [...prev, ...added].slice(0, MAX_VISION_PHOTOS);
              setActivePhotoIndex(merged.length - 1);
              return merged;
            });
            setHasAnalyzedCurrentBatch(false);
          }
        } else {
          // Chế độ Nhận diện nhanh 1 món
          const pickerOptions: ImagePicker.ImagePickerOptions = {
            mediaTypes: ['images'],
            quality: 0.85,
            allowsEditing: true,
            aspect: [1, 1],
          };

          const result = useCamera
            ? await ImagePicker.launchCameraAsync(pickerOptions)
            : await ImagePicker.launchImageLibraryAsync(pickerOptions);

          if (!result.canceled && result.assets && result.assets.length > 0) {
            const asset = result.assets[0];
            resetQuick();
            setQuickImage(asset.uri);
            await recognize(asset.uri);
          }
        }
      } catch (err) {
        console.error('Pick image error:', err);
        notify.error('Lỗi', 'Không thể mở máy ảnh hoặc thư viện ảnh.');
      } finally {
        isPickingRef.current = false;
      }
    },
    [scanMode, visionPhotos.length, resetQuick, setQuickImage, recognize]
  );

  const handleRetryCurrent = useCallback(() => {
    if (scanMode === 'vision' && visionPhotos.length > 0) {
      void runMultiVisionAnalysis(visionPhotos);
      return;
    }
    if (scanMode === 'quick' && quickImage) {
      void recognize(quickImage);
      return;
    }
    handleResetAll();
  }, [scanMode, visionPhotos, quickImage, runMultiVisionAnalysis, recognize, handleResetAll]);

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

      const primaryPhotoUri = visionPhotos[0]?.uri;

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
        photoUri: primaryPhotoUri || undefined,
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
    visionPhotos,
    addMeal,
    user,
    selectedDate,
    selectedMealType,
    totals,
  ]);

  const handleSelectDish = useCallback(
    (candidate: RecognitionResult) => {
      const scaledGrams = Math.max(
        Math.round(
          (candidate.food.servingWeightGrams || 100) * (candidate.suggestedPortion || 1)
        ),
        1
      );
      router.push({
        pathname: '/modal/food-review',
        params: {
          foodId: candidate.food.id,
          photoUri: quickImage || undefined,
          suggestedGrams: String(scaledGrams),
          defaultMealType: selectedMealType,
          foodJson: JSON.stringify(candidate.food),
        },
      });
    },
    [quickImage, selectedMealType]
  );

  const handleManualEntry = useCallback(() => {
    router.push('/modal/manual-entry');
  }, []);

  const isBusy = scanMode === 'vision' ? isVisionAnalyzing : isRecognizing;
  const activeError = scanMode === 'vision' ? visionError : quickError;
  const bestCandidate = candidates.length > 0 ? candidates[0] : null;
  const alternativeCandidates = candidates.length > 1 ? candidates.slice(1) : [];

  const isCloudActive = useMemo(() => {
    if (isOfflineForced || !isOnline) return false;
    if (scanMode === 'vision' && analysis) {
      return analysis.source !== 'local_tflite';
    }
    if (scanMode === 'quick' && bestCandidate) {
      return bestCandidate.engineUsed === 'gemini_cloud';
    }
    return true;
  }, [isOfflineForced, isOnline, scanMode, analysis, bestCandidate]);

  const bestScaledGrams = bestCandidate
    ? Math.max(
        Math.round(
          (bestCandidate.food.servingWeightGrams || 100) *
            (bestCandidate.suggestedPortion || 1)
        ),
        1
      )
    : 0;
  const bestMacros = bestCandidate
    ? NutritionCalculator.calculateFromFood(
        bestCandidate.food,
        bestCandidate.suggestedPortion || 1
      )
    : null;

  const activePreviewUri =
    scanMode === 'vision'
      ? visionPhotos[activePhotoIndex]?.uri ?? null
      : quickImage;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        { paddingTop: Math.max(insets.top, 16) },
      ]}
      showsVerticalScrollIndicator={false}
    >
      {/* 1. Header with Title & Automatic Engine Status */}
      <View style={styles.header}>
        <View style={{ flex: 1, paddingRight: 8 }}>
          <Text style={styles.headerTitle}>Quét món AI</Text>
          <Text style={styles.headerSubtitle}>
            {scanMode === 'vision'
              ? 'Chụp hoặc tải nhiều ảnh để tách nguyên liệu & gợi ý món nấu'
              : 'Nhận diện nhanh món ăn & ước lượng khẩu phần'}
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
        {activePreviewUri ? (
          <View style={styles.previewWrapper}>
            <Image source={{ uri: activePreviewUri }} style={styles.previewImage} />

            <ScanOverlay
              isAnalyzing={isBusy}
              hintText={
                isBusy
                  ? scanMode === 'vision'
                    ? isOnline && !isOfflineForced
                      ? `AI đang phân tích ${visionPhotos.length} ảnh & gợi ý món...`
                      : `Đang nhận diện ngoại tuyến ${visionPhotos.length} ảnh trên máy...`
                    : 'AI đang phân tích bức ảnh...'
                  : scanMode === 'vision'
                    ? hasAnalyzedCurrentBatch
                      ? 'Chạm vào nguyên liệu hoặc công thức bên dưới để tùy chỉnh'
                      : 'Thêm ảnh khác hoặc bấm "Phân tích & Gợi ý món" bên dưới'
                    : 'Chạm vào kết quả bên dưới để tùy chỉnh'
              }
            />

            {scanMode === 'vision' && visionPhotos.length > 1 && (
              <View style={styles.photoCounterBadge}>
                <Ionicons name="images" size={13} color="#FFFFFF" />
                <Text style={styles.photoCounterText}>
                  Ảnh {activePhotoIndex + 1}/{visionPhotos.length}
                </Text>
              </View>
            )}

            <TouchableOpacity
              style={styles.retakeFloatingBtn}
              onPress={handleResetAll}
              activeOpacity={0.8}
              accessibilityLabel="Xóa ảnh và chụp lại"
            >
              <Ionicons name="refresh" size={18} color="#FFFFFF" />
              <Text style={styles.retakeFloatingText}>
                {scanMode === 'vision' && visionPhotos.length > 1 ? 'Xóa hết' : 'Chụp lại'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.viewfinderBox}>
            <ScanOverlay
              isAnalyzing={false}
              hintText={
                scanMode === 'vision'
                  ? 'Chụp nhiều ảnh nguyên liệu / món ăn hoặc chọn nhiều ảnh từ thư viện'
                  : 'Đặt món ăn vào chính giữa khung ngắm'
              }
            />
          </View>
        )}
      </View>

      {/* 2.5 Multi-Photo Tray & Primary Analyze CTA (Vision Mode) */}
      {scanMode === 'vision' && visionPhotos.length > 0 && (
        <View style={styles.trayContainer}>
          <View style={styles.trayHeaderRow}>
            <Text style={styles.trayTitle}>
              Danh sách ảnh ({visionPhotos.length}/{MAX_VISION_PHOTOS})
            </Text>
            <Text style={styles.trayModeHint}>
              {isOnline && !isOfflineForced
                ? 'Tự động dùng AI Cloud'
                : 'Không có mạng • Tự động chạy Offline'}
            </Text>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.trayScrollContent}
          >
            {visionPhotos.map((photo, idx) => {
              const isSelected = idx === activePhotoIndex;
              return (
                <View key={photo.id} style={styles.thumbItemWrapper}>
                  <TouchableOpacity
                    style={[
                      styles.thumbBox,
                      isSelected && styles.thumbBoxActive,
                    ]}
                    onPress={() => setActivePhotoIndex(idx)}
                    activeOpacity={0.85}
                  >
                    <Image source={{ uri: photo.uri }} style={styles.thumbImage} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.thumbRemoveBtn}
                    onPress={() => handleRemoveVisionPhoto(photo.id)}
                    disabled={isBusy}
                    accessibilityLabel={`Xóa ảnh ${idx + 1}`}
                  >
                    <Ionicons name="close" size={12} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>
              );
            })}

            {visionPhotos.length < MAX_VISION_PHOTOS && !isBusy && (
              <>
                <TouchableOpacity
                  style={styles.addMoreTile}
                  onPress={() => handlePickImage(true)}
                  activeOpacity={0.75}
                >
                  <Ionicons name="camera-outline" size={20} color={colors.primary} />
                  <Text style={styles.addMoreText}>+ Chụp</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.addMoreTile}
                  onPress={() => handlePickImage(false)}
                  activeOpacity={0.75}
                >
                  <Ionicons name="images-outline" size={20} color={colors.primary} />
                  <Text style={styles.addMoreText}>+ Thư viện</Text>
                </TouchableOpacity>
              </>
            )}
          </ScrollView>

          {!isBusy && (
            <TouchableOpacity
              style={[
                styles.analyzeBatchBtn,
                hasAnalyzedCurrentBatch && styles.analyzeBatchBtnSecondary,
              ]}
              onPress={() => runMultiVisionAnalysis(visionPhotos)}
              activeOpacity={0.85}
            >
              <Ionicons
                name={hasAnalyzedCurrentBatch ? 'refresh-outline' : 'sparkles'}
                size={18}
                color={hasAnalyzedCurrentBatch ? colors.primary : '#FFFFFF'}
              />
              <Text
                style={[
                  styles.analyzeBatchBtnText,
                  hasAnalyzedCurrentBatch && styles.analyzeBatchBtnTextSecondary,
                ]}
              >
                {hasAnalyzedCurrentBatch
                  ? `Phân tích lại ${visionPhotos.length} ảnh`
                  : `Phân tích ${visionPhotos.length} ảnh & Gợi ý món`}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* 3. Control Panel (Visible when no image selected in active mode) */}
      {!activePreviewUri && (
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
              <Text style={styles.controlSecondaryText}>
                {scanMode === 'vision' ? 'Chọn nhiều ảnh' : 'Thư viện'}
              </Text>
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
              {scanMode === 'vision'
                ? 'Bạn có thể chụp liên tiếp hoặc chọn tối đa 6 ảnh nguyên liệu / món ăn. Khi mất mạng ứng dụng tự động chuyển sang nhận diện & gợi ý Offline.'
                : 'Chụp ảnh từ trên xuống góc 45° đủ sáng để AI nhận diện món ăn và ước lượng khẩu phần chính xác nhất.'}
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
                ? `Đang phân tích ${visionPhotos.length} ảnh & tìm công thức món nấu...`
                : 'Đang phân tích hình ảnh...'}
            </Text>
            <Text style={styles.analyzingDesc}>
              {isOnline && !isOfflineForced
                ? 'Hệ thống đang tổng hợp nguyên liệu, tính calo và lọc món phù hợp.'
                : 'Đang chạy mô hình TFLite ngoại tuyến ngay trên thiết bị.'}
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
          <TouchableOpacity style={styles.errorRetryBtn} onPress={handleRetryCurrent}>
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

          {analysis.source === 'local_tflite' && (
            <View style={styles.offlineResultBanner}>
              <Ionicons name="hardware-chip-outline" size={18} color={colors.primaryDark} />
              <Text style={styles.offlineResultBannerText}>
                Đã phân tích hoàn toàn Offline trên thiết bị. Khi có mạng trở lại, bữa ăn đã lưu sẽ tự động đồng bộ lên đám mây.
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
            quickAddChoices={quickAddChoices}
            onQuickAddIngredient={(id) => addQuickIngredient(id, dailyCalorieRemaining)}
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
    photoCounterBadge: {
      position: 'absolute',
      top: 14,
      left: 14,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: 'rgba(15, 23, 42, 0.75)',
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 16,
      gap: 5,
      zIndex: 20,
    },
    photoCounterText: {
      color: '#FFFFFF',
      fontSize: 12,
      fontWeight: '700',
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
    trayContainer: {
      backgroundColor: colors.card,
      borderRadius: 16,
      padding: 12,
      marginTop: 14,
      borderWidth: 1,
      borderColor: colors.border,
    },
    trayHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 10,
    },
    trayTitle: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.text,
    },
    trayModeHint: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.primary,
    },
    trayScrollContent: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingRight: 4,
    },
    thumbItemWrapper: {
      position: 'relative',
      paddingTop: 4,
      paddingRight: 4,
    },
    thumbBox: {
      width: 64,
      height: 64,
      borderRadius: 12,
      overflow: 'hidden',
      borderWidth: 2,
      borderColor: colors.borderLight,
      backgroundColor: colors.borderLight,
    },
    thumbBoxActive: {
      borderColor: colors.primary,
    },
    thumbImage: {
      width: '100%',
      height: '100%',
      resizeMode: 'cover',
    },
    thumbRemoveBtn: {
      position: 'absolute',
      top: 0,
      right: 0,
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: 'rgba(15, 23, 42, 0.85)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    addMoreTile: {
      width: 64,
      height: 64,
      borderRadius: 12,
      borderWidth: 1.5,
      borderStyle: 'dashed',
      borderColor: colors.primary,
      backgroundColor: isDark ? colors.cardElevated : colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
      marginTop: 4,
    },
    addMoreText: {
      fontSize: 10,
      fontWeight: '700',
      color: colors.primary,
    },
    analyzeBatchBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
      borderRadius: 12,
      paddingVertical: 12,
      marginTop: 12,
      gap: 8,
    },
    analyzeBatchBtnSecondary: {
      backgroundColor: isDark ? colors.cardElevated : colors.primaryLight,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    analyzeBatchBtnText: {
      fontSize: 14,
      fontWeight: '700',
      color: '#FFFFFF',
    },
    analyzeBatchBtnTextSecondary: {
      color: colors.primary,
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
      minWidth: 78,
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
    offlineResultBanner: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
      backgroundColor: colors.primaryLight,
      borderWidth: 1,
      borderColor: colors.primary,
      borderRadius: 12,
      padding: 10,
      marginTop: 14,
    },
    offlineResultBannerText: {
      flex: 1,
      fontSize: 12,
      color: colors.primaryDark,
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

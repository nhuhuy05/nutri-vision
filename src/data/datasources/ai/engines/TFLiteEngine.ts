import { IFoodClassifierEngine, AiPrediction } from '../contracts/IFoodClassifierEngine';
import { ImagePreprocessor } from '../ImagePreprocessor';
import labelsManifest from '../labels.vi.json';

export interface LabelClassEntry {
  index: number;
  id: string;
  name: string;
}

export interface LabelsManifest {
  modelVersion: string;
  labelsVersion: string;
  preprocessing: {
    inputShape: number[];
    dtype: string;
    colorSpace: string;
    range: number[];
    includePreprocessing: boolean;
    resizeMode: string;
    outputActivation: string;
  };
  classes: LabelClassEntry[];
}

/**
 * ============================================================================
 * ĐỘNG CƠ ON-DEVICE TENSORFLOW LITE (TFLiteEngine)
 * ============================================================================
 *
 * Trạng thái hiện tại (Đợt 1): Đang chạy bộ khung mô phỏng (mock) với đúng 14 nhãn
 * trong `labels.vi.json` vì file `assets/models/food_classifier.tflite` chưa được thêm vào repo.
 *
 * HƯỚNG DẪN TÍCH HỢP NATIVE (Đợt 2 — sau khi train/convert từ Colab):
 * ----------------------------------------------------------------------------
 * 1. Đặt file model đã huấn luyện vào:
 *    - `assets/models/food_classifier.tflite` (MobileNetV3Large float16, input [1, 224, 224, 3] float32 [0, 255])
 *    - Cập nhật `metro.config.js` (`assetExts.push('tflite')`).
 *
 * 2. Cài thư viện Native Bridge (`react-native-fast-tflite` v3 + Nitro + `expo-asset`):
 *    - `npx expo install react-native-fast-tflite react-native-nitro-modules expo-image-manipulator expo-asset jpeg-js buffer`
 *    - Load qua `expo-asset` để tránh `MalformedURLException` trên Android release APK:
 *      ```ts
 *      const asset = Asset.fromModule(require('../../../../../assets/models/food_classifier.tflite'));
 *      await asset.downloadAsync();
 *      const model = await loadTensorflowModel({ url: asset.localUri! }, []);
 *      ```
 *
 * 3. Chạy Inference an toàn:
 *    - Validate `model.inputs[0]` (`byteLength === 602112`) và `model.outputs[0]` trước khi `run()`.
 *    - Tuần tự hóa lời gọi `run([safeBuffer])` để tránh ghi đè output buffer dùng chung trong C++.
 *    - Copy ngay kết quả từ `new Float32Array(outputs[0])` rồi map với `this.classes`.
 * ============================================================================
 */
export class TFLiteEngine implements IFoodClassifierEngine {
  readonly name = 'TensorFlow Lite (On-Device)';
  private manifest: LabelsManifest;
  private classes: LabelClassEntry[];
  private isLoaded = false;
  private loadingPromise: Promise<boolean> | null = null;
  private activeRunPromise: Promise<void> = Promise.resolve();
  private preprocessor: ImagePreprocessor;

  constructor(preprocessor: ImagePreprocessor = new ImagePreprocessor()) {
    this.preprocessor = preprocessor;
    this.manifest = labelsManifest as LabelsManifest;
    this.classes = [...this.manifest.classes].sort((a, b) => a.index - b.index);
  }

  /**
   * Khởi tạo và nạp model TFLite vào bộ nhớ thiết bị (đảm bảo chỉ nạp 1 lần).
   */
  async loadModel(): Promise<boolean> {
    if (this.isLoaded) {
      return true;
    }
    if (this.loadingPromise) {
      return this.loadingPromise;
    }

    this.loadingPromise = (async () => {
      try {
        // TODO (Đợt 2): Lazy require('react-native-fast-tflite') và Asset.fromModule(...)
        // Không gọi require('../../../../../assets/models/food_classifier.tflite') khi file chưa tồn tại.
        this.isLoaded = true;
        return true;
      } catch (e) {
        console.warn('[TFLiteEngine] Không thể nạp model TFLite:', e);
        this.isLoaded = false;
        return false;
      } finally {
        this.loadingPromise = null;
      }
    })();

    return this.loadingPromise;
  }

  /**
   * Phân loại hình ảnh món ăn (tuần tự hóa để an toàn khi dùng chung output buffer ở Đợt 2):
   * Trả về danh sách ứng viên Top-K (xếp theo độ tin cậy giảm dần).
   */
  async classify(imageUri: string): Promise<AiPrediction[]> {
    const runTask = this.activeRunPromise.then(() => this.runClassification(imageUri));
    this.activeRunPromise = runTask.then(
      () => undefined,
      () => undefined
    );
    return runTask;
  }

  private async runClassification(imageUri: string): Promise<AiPrediction[]> {
    const loaded = await this.loadModel();
    if (!loaded) {
      throw new Error('Không thể khởi tạo mô hình TFLite ngoại tuyến.');
    }

    // 1. Tiền xử lý ảnh (giữ nguyên mock nhẹ ở Đợt 1; Đợt 2 xuất Float32Array [1, 224, 224, 3])
    await this.preprocessor.preprocess(imageUri);

    // 2. Mô phỏng inference (Đợt 2 sẽ thay bằng model.run([safeBuffer]))
    await new Promise((resolve) => setTimeout(resolve, 300));

    // 3. Trích xuất Top-3 ứng viên món Việt từ danh sách 14 nhãn chuẩn trong labels.vi.json
    const findClass = (id: string, fallbackIdx: number): LabelClassEntry =>
      this.classes.find((c) => c.id === id) ||
      this.classes[fallbackIdx] || { index: fallbackIdx, id, name: id };

    const phoBo = findClass('pho-bo', 0);
    const comTam = findClass('com-tam-suon-bi-cha', 3);
    const bunCha = findClass('bun-cha', 6);

    const topCandidates: AiPrediction[] = [
      {
        foodId: phoBo.id,
        foodName: phoBo.name,
        confidence: 0.88,
        suggestedGrams: 450,
        servingUnit: 'Tô / Bát vừa',
        engineUsed: 'tflite_local',
      },
      {
        foodId: comTam.id,
        foodName: comTam.name,
        confidence: 0.78,
        suggestedGrams: 400,
        servingUnit: 'Đĩa đầy đủ',
        engineUsed: 'tflite_local',
      },
      {
        foodId: bunCha.id,
        foodName: bunCha.name,
        confidence: 0.65,
        suggestedGrams: 450,
        servingUnit: 'Suất',
        engineUsed: 'tflite_local',
      },
    ];

    return topCandidates;
  }
}

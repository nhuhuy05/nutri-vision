import type { Asset as ExpoAssetClass } from 'expo-asset';
import type {
  ModelSource,
  TensorflowModelDelegate,
  TfliteModel,
} from 'react-native-fast-tflite';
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

const MIN_CONFIDENCE_THRESHOLD = 0.45;
const TOP_K_RESULTS = 3;

function nowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function roundMs(value: number): number {
  return Math.round(value * 100) / 100;
}

function shapeElementCount(shape: number[]): number {
  if (!shape || shape.length === 0) return 0;
  return shape.reduce((acc, dim) => acc * dim, 1);
}

/**
 * ============================================================================
 * ĐỘNG CƠ ON-DEVICE TENSORFLOW LITE (TFLiteEngine)
 * ============================================================================
 *
 * Chạy phân loại 10 món Việt ngoại tuyến qua `react-native-fast-tflite` v3 (Nitro Modules)
 * dùng CPU delegate `[]`, model `assets/models/food_classifier.tflite` (MobileNetV3Large float16).
 */
export class TFLiteEngine implements IFoodClassifierEngine {
  readonly name = 'TensorFlow Lite (On-Device)';
  private manifest: LabelsManifest;
  private classes: LabelClassEntry[];
  private model: TfliteModel | null = null;
  private isLoaded = false;
  private loadingPromise: Promise<boolean> | null = null;
  private activeRunPromise: Promise<void> = Promise.resolve();
  private lastLoadError: string | null = null;
  private preprocessor: ImagePreprocessor;

  constructor(preprocessor: ImagePreprocessor = new ImagePreprocessor()) {
    this.preprocessor = preprocessor;
    this.manifest = labelsManifest as LabelsManifest;
    this.classes = [...this.manifest.classes].sort((a, b) => a.index - b.index);
  }

  /**
   * Nạp model TFLite vào bộ nhớ thiết bị qua `expo-asset` + lazy require (chỉ nạp 1 lần).
   */
  async loadModel(): Promise<boolean> {
    if (this.isLoaded && this.model) {
      return true;
    }
    if (this.loadingPromise) {
      return this.loadingPromise;
    }

    this.loadingPromise = (async () => {
      try {
        this.lastLoadError = null;

        // Lazy require để tránh crash khi boot trên Expo Go / Jest / Web (Nitro top-level)
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { Asset } = require('expo-asset') as { Asset: typeof ExpoAssetClass };
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { loadTensorflowModel } = require('react-native-fast-tflite') as {
          loadTensorflowModel: (
            source: ModelSource,
            delegates: TensorflowModelDelegate[]
          ) => Promise<TfliteModel>;
        };

        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const modelAsset = Asset.fromModule(require('../../../../../assets/models/food_classifier.tflite'));
        await modelAsset.downloadAsync();

        const resolvedUri = modelAsset.localUri ?? modelAsset.uri;
        if (!resolvedUri) {
          throw new Error('Không tìm thấy đường dẫn file mô hình TFLite sau khi giải nén asset.');
        }

        const loadedModel = await loadTensorflowModel({ url: resolvedUri }, []);

        // Validate input / output tensor metadata ngay sau khi load
        if (!loadedModel.inputs || loadedModel.inputs.length === 0) {
          throw new Error('Mô hình TFLite thiếu thông tin tensor đầu vào.');
        }
        const inputMeta = loadedModel.inputs[0];
        const expectedInputElements = shapeElementCount(this.manifest.preprocessing.inputShape);
        if (
          inputMeta.dataType !== 'float32' ||
          shapeElementCount(inputMeta.shape) !== expectedInputElements
        ) {
          throw new Error(
            `Tensor đầu vào TFLite không khớp: ${inputMeta.dataType} [${inputMeta.shape.join(', ')}].`
          );
        }

        if (!loadedModel.outputs || loadedModel.outputs.length === 0) {
          throw new Error('Mô hình TFLite thiếu thông tin tensor đầu ra.');
        }
        const outputMeta = loadedModel.outputs[0];
        if (
          outputMeta.dataType !== 'float32' ||
          shapeElementCount(outputMeta.shape) !== this.classes.length
        ) {
          throw new Error(
            `Tensor đầu ra TFLite không khớp số lớp (${this.classes.length}): ${outputMeta.dataType} [${outputMeta.shape.join(', ')}].`
          );
        }

        this.model = loadedModel;
        this.isLoaded = true;
        return true;
      } catch (e) {
        const reason = e instanceof Error ? e.message : String(e);
        this.lastLoadError = reason;
        console.warn('[TFLiteEngine] Không thể nạp model TFLite:', reason);
        this.model = null;
        this.isLoaded = false;
        return false;
      } finally {
        this.loadingPromise = null;
      }
    })();

    return this.loadingPromise;
  }

  /**
   * Phân loại hình ảnh món ăn (tuần tự hóa để không ghi đè output buffer dùng chung trong C++).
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
    const endToEndStart = nowMs();

    const loaded = await this.loadModel();
    if (!loaded || !this.model) {
      throw new Error(
        this.lastLoadError
          ? `Không thể khởi tạo mô hình TFLite ngoại tuyến (${this.lastLoadError}).`
          : 'Không thể khởi tạo mô hình TFLite ngoại tuyến (cần bản build native APK/Dev Client).'
      );
    }

    const inputSize = this.manifest.preprocessing.inputShape[1] || 224;
    const rangeMin = this.manifest.preprocessing.range[0] ?? 0;
    const rangeMax = this.manifest.preprocessing.range[1] ?? 255;
    const resizeMode =
      this.manifest.preprocessing.resizeMode === 'stretch'
        ? 'stretch'
        : 'center_crop_1_1_then_resize';

    // 1. Tiền xử lý ảnh -> Float32Array [1, 224, 224, 3] RGB [0, 255]
    const { tensor, timings } = await this.preprocessor.toFloat32Tensor(imageUri, {
      inputSize,
      range: [rangeMin, rangeMax],
      resizeMode,
      dtype: 'float32',
    });

    const expectedBytes = inputSize * inputSize * 3 * Float32Array.BYTES_PER_ELEMENT;
    const inputBuffer: ArrayBuffer =
      tensor.byteOffset === 0 && tensor.byteLength === tensor.buffer.byteLength
        ? (tensor.buffer as ArrayBuffer)
        : (tensor.buffer.slice(
            tensor.byteOffset,
            tensor.byteOffset + tensor.byteLength
          ) as ArrayBuffer);

    // Chặn lỗi âm thầm TfLiteTensorCopyFromBuffer trong HybridTfliteModel.cpp khi lệch byteLength
    if (inputBuffer.byteLength !== expectedBytes) {
      throw new Error(
        `Kích thước tensor đầu vào không hợp lệ: ${inputBuffer.byteLength} bytes (kỳ vọng ${expectedBytes} bytes).`
      );
    }

    // 2. Chạy inference & sao chép ngay kết quả ra vùng nhớ mới
    const tInfStart = nowMs();
    const outputs = await this.model.run([inputBuffer]);
    const inferenceMs = roundMs(nowMs() - tInfStart);

    if (!outputs || outputs.length === 0 || !outputs[0]) {
      throw new Error('Mô hình TFLite không trả về dữ liệu đầu ra.');
    }

    const rawOut = outputs[0];
    const expectedOutBytes = this.classes.length * Float32Array.BYTES_PER_ELEMENT;
    if (rawOut.byteLength !== expectedOutBytes) {
      throw new Error(
        `Kích thước đầu ra TFLite không khớp: ${rawOut.byteLength} bytes (kỳ vọng ${expectedOutBytes} bytes).`
      );
    }

    const probs = new Float32Array(new Float32Array(rawOut));
    const endToEndMs = roundMs(nowMs() - endToEndStart);

    console.log(
      '[TFLiteEngine] timings:',
      JSON.stringify({
        ...timings,
        inferenceMs,
        endToEndMs,
      })
    );

    // 3. Xếp hạng Top-K theo xác suất Softmax và áp cổng loại bỏ ảnh không phải món ăn
    const ranked = this.classes
      .map((entry, idx) => ({
        entry,
        confidence: Number.isFinite(probs[idx]) ? probs[idx] : 0,
      }))
      .sort((a, b) => b.confidence - a.confidence);

    if (ranked.length === 0 || ranked[0].confidence < MIN_CONFIDENCE_THRESHOLD) {
      console.log(
        `[TFLiteEngine] Độ tin cậy quá thấp (${ranked[0]?.confidence?.toFixed(4) ?? 0} < ${MIN_CONFIDENCE_THRESHOLD}), loại bỏ kết quả.`
      );
      return [];
    }

    return ranked.slice(0, TOP_K_RESULTS).map(({ entry, confidence }) => ({
      foodId: entry.id,
      foodName: entry.name,
      confidence: Number(Math.min(Math.max(confidence, 0), 1).toFixed(4)),
      engineUsed: 'tflite_local',
    }));
  }
}

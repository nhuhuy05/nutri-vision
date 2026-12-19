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

export interface CalibrationConfig {
  temperature: number;
  minConfidence: number;
  maxUnknownProb: number;
  maxEnergy?: number;
  minMargin?: number;
  unknownClassIndex?: number;
}

export interface LabelsManifest {
  modelVersion: string;
  labelsVersion: string;
  backbone?: string;
  preprocessing: {
    inputShape: number[];
    dtype: string;
    colorSpace: string;
    range: number[];
    includePreprocessing: boolean;
    resizeMode: string;
    outputActivation: string;
  };
  calibration?: CalibrationConfig;
  classes: LabelClassEntry[];
}

const MIN_CONFIDENCE_THRESHOLD = 0.45;
const DEFAULT_MAX_UNKNOWN_PROB = 0.35;
const UNKNOWN_CLASS_ID = 'other_unknown';
const TOP_K_RESULTS = 3;

function softmaxWithTemperature(logits: Float32Array, temperature: number): Float32Array {
  const safeT = Math.max(temperature, 1e-3);
  let maxLogit = -Infinity;
  for (let i = 0; i < logits.length; i++) {
    const scaled = Number.isFinite(logits[i]) ? logits[i] / safeT : -Infinity;
    if (scaled > maxLogit) {
      maxLogit = scaled;
    }
  }
  const exps = new Float32Array(logits.length);
  let sumExp = 0;
  for (let i = 0; i < logits.length; i++) {
    const val = Number.isFinite(logits[i]) ? Math.exp(logits[i] / safeT - maxLogit) : 0;
    exps[i] = val;
    sumExp += val;
  }
  if (sumExp <= 0 || !Number.isFinite(sumExp)) {
    return exps;
  }
  for (let i = 0; i < exps.length; i++) {
    exps[i] /= sumExp;
  }
  return exps;
}

function computeFoodEnergy(logits: Float32Array, unknownIdx: number): number {
  let maxLogit = -Infinity;
  for (let i = 0; i < logits.length; i++) {
    if (i === unknownIdx) continue;
    if (Number.isFinite(logits[i]) && logits[i] > maxLogit) {
      maxLogit = logits[i];
    }
  }
  if (!Number.isFinite(maxLogit)) {
    return Infinity;
  }
  let sumExp = 0;
  for (let i = 0; i < logits.length; i++) {
    if (i === unknownIdx) continue;
    if (Number.isFinite(logits[i])) {
      sumExp += Math.exp(logits[i] - maxLogit);
    }
  }
  if (sumExp <= 0 || !Number.isFinite(sumExp)) {
    return Infinity;
  }
  return -(maxLogit + Math.log(sumExp));
}

function argmax(values: Float32Array): number {
  let bestIdx = 0;
  let bestVal = -Infinity;
  for (let i = 0; i < values.length; i++) {
    if (values[i] > bestVal) {
      bestVal = values[i];
      bestIdx = i;
    }
  }
  return bestIdx;
}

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
 * Chạy phân loại món ăn ngoại tuyến qua `react-native-fast-tflite` v3 (Nitro Modules)
 * dùng CPU delegate `[]`, model `assets/models/food_classifier.tflite` (float16 weights, float32 I/O).
 * Hỗ trợ cả `outputActivation: "softmax"` (v1.0.0) và `"logits"` kèm Temperature Scaling +
 * Free-Energy + `other_unknown` OOD rejection (v2.0.0).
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

    const rawValues = new Float32Array(new Float32Array(rawOut));
    const endToEndMs = roundMs(nowMs() - endToEndStart);

    console.log(
      '[TFLiteEngine] timings:',
      JSON.stringify({
        ...timings,
        inferenceMs,
        endToEndMs,
      })
    );

    // 3. Chuyển đổi logits -> xác suất (Temperature Scaling) & tính Free-Energy OOD score
    const cal = this.manifest.calibration;
    const isLogits = this.manifest.preprocessing.outputActivation === 'logits';
    const configuredUnknownIdx =
      typeof cal?.unknownClassIndex === 'number' &&
      cal.unknownClassIndex >= 0 &&
      cal.unknownClassIndex < this.classes.length
        ? cal.unknownClassIndex
        : this.classes.findIndex((c) => c.id === UNKNOWN_CLASS_ID);

    const probs = isLogits
      ? softmaxWithTemperature(rawValues, cal?.temperature ?? 1.0)
      : rawValues;
    const energy = isLogits ? computeFoodEnergy(rawValues, configuredUnknownIdx) : null;
    const unknownProb = configuredUnknownIdx >= 0 ? probs[configuredUnknownIdx] : 0;
    const topOverallIdx = argmax(probs);

    // Xếp hạng chỉ các lớp món ăn (không bao giờ trả về other_unknown cho người dùng)
    const ranked = this.classes
      .map((entry, idx) => ({
        entry,
        confidence: Number.isFinite(probs[idx]) ? probs[idx] : 0,
      }))
      .filter(({ entry }) => entry.id !== UNKNOWN_CLASS_ID)
      .sort((a, b) => b.confidence - a.confidence);

    const top1Prob = ranked[0]?.confidence ?? 0;
    const secondProb = ranked[1]?.confidence ?? 0;
    const margin = top1Prob - secondProb;
    const minConfidence = cal?.minConfidence ?? MIN_CONFIDENCE_THRESHOLD;
    const maxUnknownProb = cal?.maxUnknownProb ?? DEFAULT_MAX_UNKNOWN_PROB;

    console.log(
      '[TFLiteEngine] ood:',
      JSON.stringify({
        top1Id: ranked[0]?.entry.id ?? null,
        top1Prob: roundMs(top1Prob * 100) / 100,
        secondProb: roundMs(secondProb * 100) / 100,
        margin: roundMs(margin * 100) / 100,
        unknownProb: roundMs(unknownProb * 100) / 100,
        energy: energy !== null && Number.isFinite(energy) ? roundMs(energy) : null,
        maxEnergy: typeof cal?.maxEnergy === 'number' ? cal.maxEnergy : null,
      })
    );

    if (configuredUnknownIdx >= 0 && topOverallIdx === configuredUnknownIdx) {
      console.log(
        `[TFLiteEngine] Từ chối OOD: lớp cao nhất là other_unknown (${unknownProb.toFixed(4)}).`
      );
      return [];
    }

    if (configuredUnknownIdx >= 0 && unknownProb >= maxUnknownProb) {
      console.log(
        `[TFLiteEngine] Từ chối OOD: xác suất other_unknown cao (${unknownProb.toFixed(4)} >= ${maxUnknownProb}).`
      );
      return [];
    }

    if (
      energy !== null &&
      typeof cal?.maxEnergy === 'number' &&
      Number.isFinite(cal.maxEnergy) &&
      energy > cal.maxEnergy
    ) {
      console.log(
        `[TFLiteEngine] Từ chối OOD: Energy quá cao (${energy.toFixed(3)} > ${cal.maxEnergy}).`
      );
      return [];
    }

    if (ranked.length === 0 || top1Prob < minConfidence) {
      console.log(
        `[TFLiteEngine] Độ tin cậy quá thấp (${top1Prob.toFixed(4)} < ${minConfidence}), loại bỏ kết quả.`
      );
      return [];
    }

    if (typeof cal?.minMargin === 'number' && top1Prob < 0.65 && margin < cal.minMargin) {
      console.log(
        `[TFLiteEngine] Từ chối do mơ hồ: chênh lệch top1-top2 nhỏ (${margin.toFixed(4)} < ${cal.minMargin}).`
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

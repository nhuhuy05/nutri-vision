import type { Asset as ExpoAssetClass } from 'expo-asset';
import type {
  ModelSource,
  TensorflowModelDelegate,
  TfliteModel,
} from 'react-native-fast-tflite';
import { ImagePreprocessor } from '../ImagePreprocessor';
import ingredientLabelsManifest from '../ingredient_labels.vi.json';

export interface IngredientClassEntry {
  index: number;
  id: string;
  name: string;
}

export interface IngredientLabelsManifest {
  modelVersion: string;
  labelsVersion: string;
  minimumConfidence?: number;
  preprocessing: {
    inputShape: number[];
    dtype: string;
    colorSpace: string;
    range: number[];
    includePreprocessing: boolean;
    resizeMode: string;
    outputActivation: string;
  };
  classes: IngredientClassEntry[];
}

export interface IngredientPrediction {
  id: string;
  name: string;
  confidence: number;
}

function shapeElementCount(shape: number[]): number {
  if (!shape || shape.length === 0) return 0;
  return shape.reduce((acc, dim) => acc * dim, 1);
}

/**
 * Động cơ TFLite On-Device phân loại nguyên liệu rau củ (`assets/models/ingredient_classifier.tflite`).
 * Sử dụng lazy require tương tự TFLiteEngine để tương thích an toàn trên mọi môi trường.
 */
export class IngredientClassifierEngine {
  readonly name = 'Ingredient TFLite (On-Device)';
  private manifest: IngredientLabelsManifest;
  private classes: IngredientClassEntry[];
  private model: TfliteModel | null = null;
  private isLoaded = false;
  private loadingPromise: Promise<boolean> | null = null;
  private activeRunPromise: Promise<void> = Promise.resolve();
  private lastLoadError: string | null = null;
  private preprocessor: ImagePreprocessor;

  constructor(preprocessor: ImagePreprocessor = new ImagePreprocessor()) {
    this.preprocessor = preprocessor;
    this.manifest = ingredientLabelsManifest as IngredientLabelsManifest;
    this.classes = [...this.manifest.classes].sort((a, b) => a.index - b.index);
  }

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
        const modelAsset = Asset.fromModule(require('../../../../../assets/models/ingredient_classifier.tflite'));
        await modelAsset.downloadAsync();

        const resolvedUri = modelAsset.localUri ?? modelAsset.uri;
        if (!resolvedUri) {
          throw new Error('Không tìm thấy đường dẫn file mô hình nguyên liệu TFLite.');
        }

        const loadedModel = await loadTensorflowModel({ url: resolvedUri }, []);

        if (!loadedModel.inputs || loadedModel.inputs.length === 0) {
          throw new Error('Mô hình nguyên liệu TFLite thiếu tensor đầu vào.');
        }
        const inputMeta = loadedModel.inputs[0];
        const expectedInputElements = shapeElementCount(this.manifest.preprocessing.inputShape);
        if (
          inputMeta.dataType !== 'float32' ||
          shapeElementCount(inputMeta.shape) !== expectedInputElements
        ) {
          throw new Error(
            `Tensor đầu vào nguyên liệu không khớp: ${inputMeta.dataType} [${inputMeta.shape.join(', ')}].`
          );
        }

        if (!loadedModel.outputs || loadedModel.outputs.length === 0) {
          throw new Error('Mô hình nguyên liệu TFLite thiếu tensor đầu ra.');
        }
        const outputMeta = loadedModel.outputs[0];
        if (
          outputMeta.dataType !== 'float32' ||
          shapeElementCount(outputMeta.shape) !== this.classes.length
        ) {
          throw new Error(
            `Tensor đầu ra nguyên liệu không khớp (${this.classes.length} lớp).`
          );
        }

        this.model = loadedModel;
        this.isLoaded = true;
        return true;
      } catch (e) {
        const reason = e instanceof Error ? e.message : String(e);
        this.lastLoadError = reason;
        console.warn('[IngredientClassifierEngine] Không thể nạp model TFLite:', reason);
        this.model = null;
        this.isLoaded = false;
        return false;
      } finally {
        this.loadingPromise = null;
      }
    })();

    return this.loadingPromise;
  }

  async classify(imageUri: string): Promise<IngredientPrediction[]> {
    const runTask = this.activeRunPromise.then(() => this.runClassification(imageUri));
    this.activeRunPromise = runTask.then(
      () => undefined,
      () => undefined
    );
    return runTask;
  }

  private async runClassification(imageUri: string): Promise<IngredientPrediction[]> {
    const loaded = await this.loadModel();
    if (!loaded || !this.model) {
      throw new Error(
        this.lastLoadError
          ? `Không thể khởi tạo mô hình nguyên liệu ngoại tuyến (${this.lastLoadError}).`
          : 'Nhận diện nguyên liệu ngoại tuyến cần bản cài APK / Development Build có hỗ trợ TFLite.'
      );
    }

    const inputSize = this.manifest.preprocessing.inputShape[1] || 224;
    const rangeMin = this.manifest.preprocessing.range[0] ?? 0;
    const rangeMax = this.manifest.preprocessing.range[1] ?? 255;
    const resizeMode =
      this.manifest.preprocessing.resizeMode === 'stretch'
        ? 'stretch'
        : 'center_crop_1_1_then_resize';

    const { tensor } = await this.preprocessor.toFloat32Tensor(imageUri, {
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

    if (inputBuffer.byteLength !== expectedBytes) {
      throw new Error('Kích thước tensor đầu vào nguyên liệu không hợp lệ.');
    }

    const outputs = await this.model.run([inputBuffer]);
    if (!outputs || outputs.length === 0 || !outputs[0]) {
      throw new Error('Mô hình nguyên liệu không trả về dữ liệu đầu ra.');
    }

    const rawOut = outputs[0];
    const expectedOutBytes = this.classes.length * Float32Array.BYTES_PER_ELEMENT;
    if (rawOut.byteLength !== expectedOutBytes) {
      throw new Error('Kích thước đầu ra mô hình nguyên liệu không khớp.');
    }

    const probs = new Float32Array(new Float32Array(rawOut));
    const ranked = this.classes
      .map((entry, idx) => ({
        id: entry.id,
        name: entry.name,
        confidence: Number.isFinite(probs[idx]) ? probs[idx] : 0,
      }))
      .sort((a, b) => b.confidence - a.confidence);

    const minConf = this.manifest.minimumConfidence ?? 0.8;
    if (ranked.length === 0 || ranked[0].confidence < minConf) {
      return [];
    }

    return ranked
      .filter((item) => item.confidence >= 0.05)
      .slice(0, 3)
      .map((item) => ({
        ...item,
        confidence: Number(Math.min(Math.max(item.confidence, 0), 1).toFixed(4)),
      }));
  }
}

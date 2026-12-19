import { Buffer } from 'buffer';
import jpeg from 'jpeg-js';
import type { ImageManipulator as ImageManipulatorType, ImageRef, SaveFormat as SaveFormatType } from 'expo-image-manipulator';

type ManipulatorCtx = ReturnType<typeof ImageManipulatorType.manipulate>;

export interface PreprocessedImage {
  uri: string;
  width: number;
  height: number;
  channels: number;
}

export interface ModelPreprocessConfig {
  inputSize: number;
  range: [number, number];
  resizeMode: 'center_crop_1_1_then_resize' | 'stretch';
  dtype: 'float32';
}

export interface PreprocessTimings {
  manipulateMs: number;
  decodeMs: number;
  tensorMs: number;
  totalMs: number;
}

export interface TensorPreprocessResult {
  tensor: Float32Array;
  width: number;
  height: number;
  channels: 3;
  timings: PreprocessTimings;
}

export interface Base64ImagePayload {
  base64: string;
  mimeType: string;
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

function inferMimeTypeFromUri(imageUri: string): string {
  const clean = imageUri.split('?')[0].toLowerCase();
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.heic') || clean.endsWith('.heif')) return 'image/heic';
  return 'image/jpeg';
}

export class ImagePreprocessor {
  private targetSize = 224;

  /**
   * Chuẩn bị thông số hình ảnh cơ bản.
   */
  async preprocess(imageUri: string): Promise<PreprocessedImage> {
    if (!imageUri) {
      throw new Error('Image URI cannot be empty');
    }

    return {
      uri: imageUri,
      width: this.targetSize,
      height: this.targetSize,
      channels: 3,
    };
  }

  /**
   * Tiền xử lý ảnh thật cho model TFLite (nhúng EXIF orientation, center-crop 1:1,
   * resize bilinear tương đương sang inputSize x inputSize, decode JPEG -> RGBA -> RGB Float32Array)
   * đồng thời đo thời gian từng chặng để kiểm chuẩn trên máy thật.
   */
  async toFloat32Tensor(
    imageUri: string,
    config: ModelPreprocessConfig
  ): Promise<TensorPreprocessResult> {
    if (!imageUri) {
      throw new Error('Image URI cannot be empty');
    }

    const totalStart = nowMs();

    // Lazy require để tránh khởi tạo Expo native module khi app chưa cần (Jest / Web / boot)
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const manipulatorMod = require('expo-image-manipulator') as {
      ImageManipulator: typeof ImageManipulatorType;
      SaveFormat: typeof SaveFormatType;
    };
    const { ImageManipulator, SaveFormat } = manipulatorMod;

    let loadCtx: ManipulatorCtx | null = null;
    let baseRef: ImageRef | null = null;
    let procCtx: ManipulatorCtx | null = null;
    let finalRef: ImageRef | null = null;

    let base64Jpeg: string | undefined;
    const tManipStart = nowMs();
    try {
      // Downsample ngay khi decode native nhằm tiết kiệm RAM và bake EXIF orientation
      loadCtx = ImageManipulator.manipulate(imageUri, {
        maxWidth: 1024,
        maxHeight: 1024,
      });
      const renderedBase = await loadCtx.renderAsync();
      baseRef = renderedBase;

      const srcW = renderedBase.width;
      const srcH = renderedBase.height;

      const nextProcCtx = ImageManipulator.manipulate(renderedBase);
      procCtx = nextProcCtx;
      if (config.resizeMode === 'center_crop_1_1_then_resize' && srcW !== srcH) {
        const cropSize = Math.min(srcW, srcH);
        const originX = Math.floor((srcW - cropSize) / 2);
        const originY = Math.floor((srcH - cropSize) / 2);
        nextProcCtx.crop({ originX, originY, width: cropSize, height: cropSize });
      }
      nextProcCtx.resize({ width: config.inputSize, height: config.inputSize });

      const renderedFinal = await nextProcCtx.renderAsync();
      finalRef = renderedFinal;
      const saved = await renderedFinal.saveAsync({
        format: SaveFormat.JPEG,
        compress: 1,
        base64: true,
      });
      base64Jpeg = saved.base64;
    } finally {
      try {
        finalRef?.release?.();
      } catch {}
      try {
        procCtx?.release?.();
      } catch {}
      try {
        baseRef?.release?.();
      } catch {}
      try {
        loadCtx?.release?.();
      } catch {}
    }
    const manipulateMs = roundMs(nowMs() - tManipStart);

    if (!base64Jpeg) {
      throw new Error('Không thể xuất dữ liệu ảnh JPEG đã chuẩn hóa từ ImageManipulator.');
    }

    // Chặng 2: Decode JPEG -> RGBA
    const tDecodeStart = nowMs();
    const jpegBytes = Buffer.from(base64Jpeg, 'base64');
    const decoded = jpeg.decode(jpegBytes, { useTArray: true, formatAsRGBA: true });
    const decodeMs = roundMs(nowMs() - tDecodeStart);

    if (decoded.width !== config.inputSize || decoded.height !== config.inputSize) {
      throw new Error(
        `Kích thước ảnh sau decode (${decoded.width}x${decoded.height}) không khớp ${config.inputSize}x${config.inputSize}.`
      );
    }

    // Chặng 3: Chuyển RGBA -> RGB Float32Array khớp dải giá trị lúc train
    const tTensorStart = nowMs();
    const pixelCount = config.inputSize * config.inputSize;
    const rgba = decoded.data;
    if (rgba.length !== pixelCount * 4) {
      throw new Error(
        `Độ dài buffer RGBA không hợp lệ: ${rgba.length} (kỳ vọng ${pixelCount * 4}).`
      );
    }

    const tensor = new Float32Array(pixelCount * 3);
    const [rangeMin, rangeMax] = config.range;

    if (rangeMin === 0 && rangeMax === 255) {
      // MobileNetV3Large(include_preprocessing=True) đã tích hợp Rescaling nội bộ, giữ [0, 255]
      for (let p = 0, s = 0, d = 0; p < pixelCount; p++, s += 4, d += 3) {
        tensor[d] = rgba[s];
        tensor[d + 1] = rgba[s + 1];
        tensor[d + 2] = rgba[s + 2];
      }
    } else {
      const scale = (rangeMax - rangeMin) / 255;
      for (let p = 0, s = 0, d = 0; p < pixelCount; p++, s += 4, d += 3) {
        tensor[d] = rgba[s] * scale + rangeMin;
        tensor[d + 1] = rgba[s + 1] * scale + rangeMin;
        tensor[d + 2] = rgba[s + 2] * scale + rangeMin;
      }
    }

    const tensorMs = roundMs(nowMs() - tTensorStart);
    const totalMs = roundMs(nowMs() - totalStart);
    const timings: PreprocessTimings = { manipulateMs, decodeMs, tensorMs, totalMs };

    console.log('[ImagePreprocessor] timings:', JSON.stringify(timings));

    return {
      tensor,
      width: config.inputSize,
      height: config.inputSize,
      channels: 3,
      timings,
    };
  }

  /**
   * Chuyển đổi URI ảnh (từ Camera/Gallery) thành Base64 kèm MIME type chính xác
   * phục vụ gửi lên Cloud Vision API (Gemini 2.5 Flash).
   */
  async toBase64WithMime(imageUri: string): Promise<Base64ImagePayload> {
    if (!imageUri) {
      throw new Error('Image URI cannot be empty');
    }

    if (imageUri.startsWith('data:image')) {
      const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(imageUri);
      if (match) {
        return { mimeType: match[1], base64: match[2] };
      }
      const parts = imageUri.split(',');
      return {
        mimeType: 'image/jpeg',
        base64: parts[1] || imageUri,
      };
    }

    // Nếu đã là chuỗi Base64 thuần túy
    if (
      !imageUri.startsWith('file://') &&
      !imageUri.startsWith('http://') &&
      !imageUri.startsWith('https://') &&
      !imageUri.startsWith('content://') &&
      imageUri.length > 200
    ) {
      return { mimeType: 'image/jpeg', base64: imageUri };
    }

    const response = await fetch(imageUri);
    const blob = await response.blob();
    const detectedMime =
      blob.type && blob.type.startsWith('image/')
        ? blob.type
        : inferMimeTypeFromUri(imageUri);

    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const dataUrl = reader.result as string;
        const base64 = dataUrl.split(',')[1] || dataUrl;
        resolve({ base64, mimeType: detectedMime });
      };
      reader.onerror = (err) => reject(new Error(`Failed to convert image to base64: ${err}`));
      reader.readAsDataURL(blob);
    });
  }

  /**
   * Nén ảnh kích thước vừa phải (mặc định tối đa 1024px, chất lượng 0.78) sang Base64
   * để gửi nhiều ảnh cùng lúc lên Cloud Vision nhanh và tiết kiệm băng thông / RAM.
   */
  async toCompressedBase64ForCloud(
    imageUri: string,
    maxDim: number = 1024,
    compress: number = 0.78
  ): Promise<Base64ImagePayload> {
    if (!imageUri) {
      throw new Error('Image URI cannot be empty');
    }
    if (imageUri.startsWith('data:image')) {
      return this.toBase64WithMime(imageUri);
    }

    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const manipulatorMod = require('expo-image-manipulator') as {
        ImageManipulator: typeof ImageManipulatorType;
        SaveFormat: typeof SaveFormatType;
      };
      const { ImageManipulator, SaveFormat } = manipulatorMod;

      let ctx: ManipulatorCtx | null = null;
      let ref: ImageRef | null = null;
      try {
        ctx = ImageManipulator.manipulate(imageUri, {
          maxWidth: maxDim,
          maxHeight: maxDim,
        });
        ref = await ctx.renderAsync();
        const saved = await ref.saveAsync({
          format: SaveFormat.JPEG,
          compress,
          base64: true,
        });
        if (saved.base64) {
          return { base64: saved.base64, mimeType: 'image/jpeg' };
        }
      } finally {
        try {
          ref?.release?.();
        } catch {}
        try {
          ctx?.release?.();
        } catch {}
      }
    } catch {
      // Fallback sang đọc trực tiếp nếu môi trường không có native ImageManipulator (Web/Test)
    }

    return this.toBase64WithMime(imageUri);
  }

  /**
   * Chuyển đổi URI ảnh (từ Camera/Gallery) thành chuỗi Base64 nguyên chất
   * phục vụ gửi lên Cloud Vision API (Gemini 2.5 Flash).
   */
  async toBase64(imageUri: string): Promise<string> {
    const { base64 } = await this.toBase64WithMime(imageUri);
    return base64;
  }
}

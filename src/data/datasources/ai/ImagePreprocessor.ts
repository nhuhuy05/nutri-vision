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

export interface Base64ImagePayload {
  base64: string;
  mimeType: string;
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
   * Chuẩn bị thông số hình ảnh cho On-Device TFLite (kích thước chuẩn 224x224x3).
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
   * Chuyển đổi URI ảnh (từ Camera/Gallery) thành chuỗi Base64 nguyên chất
   * phục vụ gửi lên Cloud Vision API (Gemini 2.5 Flash).
   */
  async toBase64(imageUri: string): Promise<string> {
    const { base64 } = await this.toBase64WithMime(imageUri);
    return base64;
  }
}

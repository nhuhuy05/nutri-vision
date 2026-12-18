import { AiPrediction } from './contracts/IFoodClassifierEngine';
import { GeminiVisionEngine } from './engines/GeminiVisionEngine';
import { TFLiteEngine } from './engines/TFLiteEngine';
import { NetworkInfo } from '../../infrastructure/NetworkInfo';

/**
 * Bộ điều phối Hybrid Strategy cho nhận diện món ăn:
 * - Khi EXPO_PUBLIC_AI_MODE=offline_only: Ép chạy On-Device TFLite (không gọi Gemini).
 * - Khi CÓ MẠNG: Ưu tiên gọi Gemini 2.5 Flash Vision (Cloud) để nhận diện sâu & bóc tách nguyên liệu.
 * - Khi MẤT MẠNG hoặc API gặp sự cố: Tự động chuyển mạch sang TFLite Engine (On-Device).
 */
export class RecognitionStrategy {
  constructor(
    private geminiEngine: GeminiVisionEngine = new GeminiVisionEngine(),
    private tfliteEngine: TFLiteEngine = new TFLiteEngine(),
    private networkInfo: NetworkInfo = new NetworkInfo()
  ) {}

  async recognize(imageUri: string): Promise<AiPrediction[]> {
    const aiMode = process.env.EXPO_PUBLIC_AI_MODE?.trim();
    if (aiMode === 'offline_only') {
      console.log('[RecognitionStrategy] Chế độ offline_only. Sử dụng On-Device TFLite Engine.');
      return await this.tfliteEngine.classify(imageUri);
    }

    const isOnline = await this.networkInfo.isConnected();

    if (isOnline) {
      try {
        return await this.geminiEngine.classify(imageUri);
      } catch (err) {
        console.warn(
          '[RecognitionStrategy] Cloud AI (Gemini) không khả dụng, tự động chuyển sang On-Device TFLite:',
          err
        );
        return await this.tfliteEngine.classify(imageUri);
      }
    }

    console.log('[RecognitionStrategy] Thiết bị đang Offline. Sử dụng On-Device TFLite Engine.');
    return await this.tfliteEngine.classify(imageUri);
  }
}

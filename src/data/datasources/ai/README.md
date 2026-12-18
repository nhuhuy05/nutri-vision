# 🧠 Module Trí Tuệ Nhân Tạo (AI Subsystem) — NutriVision

> Thư mục: `src/data/datasources/ai/`  
> Kiến trúc: **Hybrid Architecture (Cloud LLM + On-Device TFLite)**

---

## 1. Tổng quan Kiến trúc

NutriVision kết hợp 2 động cơ AI hoạt động thông qua bộ điều phối `RecognitionStrategy`:

```
                           [Ảnh món ăn]
                                │
                                ▼
                     RecognitionStrategy.ts
                     /                    \
      [Hybrid & Có mạng]        [offline_only / Mất mạng / Lỗi API]
               │                                 │
               ▼                                 ▼
     GeminiVisionEngine.ts                TFLiteEngine.ts
   (Google Gemini 2.5 Flash)         (On-Device TensorFlow Lite)
```

1. **`GeminiVisionEngine.ts` (Cloud Vision)**:
   - Sử dụng mô hình đa phương thức **Gemini 2.5 Flash** qua Google AI Studio.
   - Nhận diện món ăn Việt Nam, bóc tách nguyên liệu và ước lượng số gam thực tế.
   - Hỗ trợ chế độ `EXPO_PUBLIC_AI_MODE=offline_only` trong `.env` để tắt hoàn toàn đường Cloud khi kiểm thử offline.

2. **`TFLiteEngine.ts` (On-Device Local AI)**:
   - Chạy hoàn toàn trên thiết bị (Offline 100%).
   - Model `v1.0.0` hiện phủ **10/14 món Việt** từ dataset sạch trong `labels.vi.json` (tất cả 14 món vẫn giữ nguyên trong SQLite `vietnameseFoods.ts` để tra cứu thủ công; 4 món `pho-ga`, `banh-mi-op-la`, `cha-gio`, `ca-phe-sua-da` sẽ bổ sung ở `v1.1.0`).

---

## 2. Chuẩn tiền xử lý & Tích hợp Model TFLite (Keras MobileNetV3Large)

> **Cảnh báo tránh sai âm thầm:** Keras `MobileNetV3Large` mặc định (`include_preprocessing=True`) **đã nhúng sẵn lớp `Rescaling` (`x / 127.5 - 1.0`)** bên trong model. **TUYỆT ĐỐI KHÔNG** chia pixel cho `255` hay đưa về `[-1, 1]` ở phía TypeScript, nếu không ảnh sẽ bị chuẩn hóa 2 lần (double normalization).

### Hợp đồng Input / Output bắt buộc
- **Kiến trúc**: `tf.keras.applications.MobileNetV3Large(input_shape=(224, 224, 3), include_top=False, include_preprocessing=True)` + `Dense(10, activation='softmax')`.
- **Quantization**: `optimizations=[tf.lite.Optimize.DEFAULT]` + `supported_types=[tf.float16]` (nén trọng số sang float16; **giữ nguyên input/output là `float32`**).
- **Input tensor**: `[1, 224, 224, 3]`, `float32` (`Float32Array`, đúng `602.112` bytes), kênh màu **`RGB`**, dải giá trị **`[0, 255]`**, tiền xử lý **center-crop `1:1`** trước khi resize bilinear `224×224`.
- **Output tensor**: `[1, 10]`, `float32` (xác suất Softmax cho 10 lớp trong `labels.vi.json`).

### Quy trình tích hợp Native (Đợt 2)
1. Chạy `scripts/ml/train_vn_food_classifier.py` trên Google Colab để tạo `food_classifier.tflite` và kiểm chứng với `tf.lite.Interpreter`.
2. Copy file vào `assets/models/food_classifier.tflite`, thêm `config.resolver.assetExts.push('tflite')` vào `metro.config.js`.
3. Cài thư viện:
   ```bash
   npx expo install react-native-fast-tflite react-native-nitro-modules expo-image-manipulator expo-asset jpeg-js buffer
   ```
4. Trong `TFLiteEngine.ts`:
   - Dùng lazy `require('react-native-fast-tflite')` (tránh crash khi khởi động trên môi trường không hỗ trợ Nitro).
   - Nạp asset qua `Asset.fromModule(require('../../../../../assets/models/food_classifier.tflite')).downloadAsync()` rồi truyền `{ url: asset.localUri! }` với CPU delegate `[]` (tránh lỗi `MalformedURLException` trên Android release APK).
   - Validate `model.inputs[0]` / `model.outputs[0]`, kiểm tra `byteLength === 602112` trước `model.run([safeBuffer])`, tuần tự hóa `run()` và copy ngay `new Float32Array(outputs[0])`.

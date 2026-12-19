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
   - Hỗ trợ cả **v1.0.0** (`MobileNetV3Large`, 10 món Việt, output `softmax`) và **v2.0.0** (`EfficientNetV2B0`, **40 món ăn + 1 lớp `other_unknown`**, output raw **`logits`** kèm **Temperature Scaling + Free-Energy OOD rejection**).
   - Danh mục SQLite (`vietnameseFoods.ts`) đã mở rộng lên **43 món** để tra cứu thủ công và đồng bộ với toàn bộ 40 món của model `v2.0.0`.

---

## 2. Chuẩn tiền xử lý & Tích hợp Model TFLite (Keras `EfficientNetV2B0` / `MobileNetV3Large`)

> **Cảnh báo tránh sai âm thầm:** Keras `EfficientNetV2B0` và `MobileNetV3Large` mặc định (`include_preprocessing=True`) **đã nhúng sẵn lớp `Rescaling` nội bộ** bên trong model. **TUYỆT ĐỐI KHÔNG** chia pixel cho `255` hay đưa về `[-1, 1]` ở phía TypeScript, nếu không ảnh sẽ bị chuẩn hóa 2 lần (double normalization).

### Hợp đồng Input / Output bắt buộc
- **Kiến trúc v2.0.0**: `tf.keras.applications.EfficientNetV2B0(input_shape=(224, 224, 3), include_top=False, include_preprocessing=True)` + `Dense(41, activation=None, name='logits')` (40 lớp món ăn + lớp `40: other_unknown`).
- **Quantization**: `optimizations=[tf.lite.Optimize.DEFAULT]` + `supported_types=[tf.float16]` (nén trọng số sang float16; **giữ nguyên input/output là `float32`**).
- **Input tensor**: `[1, 224, 224, 3]`, `float32` (`Float32Array`, đúng `602.112` bytes), kênh màu **`RGB`**, dải giá trị **`[0, 255]`**, tiền xử lý **center-crop `1:1`** trước khi resize bilinear `224×224`.
- **Output tensor**:
  - `v1.0.0`: `[1, 10]`, `float32` (`outputActivation: "softmax"`).
  - `v2.0.0`: `[1, 41]`, `float32` (`outputActivation: "logits"`); `TFLiteEngine` áp dụng **Temperature Scaling**, **Free-Energy** (`-logSumExp(food_logits)`), kiểm tra xác suất `other_unknown` và khoảng cách `top1 - top2` trước khi hiển thị món.

### Quy trình huấn luyện & tích hợp v2.0.0
1. Chạy notebook `scripts/ml/nutrivision_v2_colab.ipynb` trên Google Colab (T4 GPU) để tải dữ liệu (`vn-food-combined-2026` + `ethz/food101` + `clane9/imagenet-100` + ảnh tổng hợp non-food), train, hiệu chuẩn `temperature` & `maxEnergy`, kiểm chứng `tf.lite.Interpreter` và tải về `nutrivision_v2_artifacts.zip`.
2. Giải nén và cập nhật đồng bộ cùng lúc: `assets/models/food_classifier.tflite`, `src/data/datasources/ai/labels.vi.json`, `scripts/ml/golden_test_vectors.json`.
3. Cài thư viện:
   ```bash
   npx expo install react-native-fast-tflite react-native-nitro-modules expo-image-manipulator expo-asset jpeg-js buffer
   ```
4. Trong `TFLiteEngine.ts`:
   - Dùng lazy `require('react-native-fast-tflite')` (tránh crash khi khởi động trên môi trường không hỗ trợ Nitro).
   - Nạp asset qua `Asset.fromModule(require('../../../../../assets/models/food_classifier.tflite')).downloadAsync()` rồi truyền `{ url: asset.localUri! }` với CPU delegate `[]` (tránh lỗi `MalformedURLException` trên Android release APK).
   - Validate `model.inputs[0]` / `model.outputs[0]`, kiểm tra `byteLength === 602112` trước `model.run([safeBuffer])`, tuần tự hóa `run()` và copy ngay `new Float32Array(outputs[0])`.

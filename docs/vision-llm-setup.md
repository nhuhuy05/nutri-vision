# Cấu hình Vision LLM (Gemini) cho tính năng Nhận diện Nguyên liệu & Gợi ý Món ăn

## 1. Cấu hình nhanh cho môi trường Dev
Tạo file `.env` ở thư mục gốc dự án (tham khảo `.env.example`):

```env
EXPO_PUBLIC_GEMINI_API_KEY=AIzaSy...
EXPO_PUBLIC_GEMINI_MODEL=gemini-2.5-flash
```

Sau khi thêm biến môi trường, khởi động lại Expo:

```bash
npx expo start -c
```

> Nếu chưa cấu hình `EXPO_PUBLIC_GEMINI_API_KEY`, ứng dụng sẽ tự động chạy ở **Chế độ Demo** với dữ liệu mẫu để bạn có thể kiểm thử toàn bộ giao diện (tách nguyên liệu, tăng/giảm gram, tính lại calo, gợi ý món và lưu nhật ký).

## 2. Cấu hình bảo mật cho Production (Supabase Edge Function)
Để không lộ API key ở phía client trong bản release, bạn có thể triển khai một Supabase Edge Function (ví dụ `analyze-food-ingredients`) nhận `{ action: 'analyze_image' | 'suggest_recipes', ... }`, gọi Gemini API từ server với secret `GEMINI_API_KEY`, rồi trỏ biến:

```env
EXPO_PUBLIC_VISION_EDGE_URL=https://<project-ref>.supabase.co/functions/v1/analyze-food-ingredients
```

-- ==============================================================================
-- SEED V2: Bổ sung 14 món Việt mở rộng (Chay, Eat Clean, Keto/Low-carb, Tăng cơ)
-- cho hệ thống ML Food Recommendation và đồng bộ khóa ngoại meal_logs.
-- ==============================================================================

INSERT INTO public.foods (
  id, source, created_by, name, name_en, name_normalized, category_code, ai_class_label,
  calories_100g, protein_100g, carbs_100g, fat_100g, fiber_100g, sugar_100g, sodium_mg_100g, seed_version
) VALUES
  ('pho-chay-nam', 'seed', NULL, 'Phở chay nấm đậu hũ', 'Vegan Mushroom & Tofu Pho', 'pho chay nam dau hu', 'soup', NULL, 81.0, 3.8, 12.9, 1.4, 0, 0, 0, 2),
  ('bun-rieu-chay', 'seed', NULL, 'Bún riêu chay đậu hũ nấm', 'Vegan Tomato & Tofu Vermicelli Soup', 'bun rieu chay dau hu nam', 'soup', NULL, 82.2, 3.8, 12.4, 1.8, 0, 0, 0, 2),
  ('com-gao-lut-dau-hu-nam', 'seed', NULL, 'Cơm gạo lứt đậu hũ sốt nấm', 'Brown Rice with Braised Tofu & Mushrooms', 'com gao lut dau hu sot nam', 'rice', NULL, 116.7, 5.6, 17.2, 2.5, 0, 0, 0, 2),
  ('goi-cuon-chay-bo', 'seed', NULL, 'Gỏi cuốn chay nấm bơ (2 cuốn)', 'Vegan Avocado & Mushroom Spring Rolls', 'goi cuon chay nam bo (2 cuon)', 'snack', NULL, 112.5, 5.0, 15.0, 3.8, 0, 0, 0, 2),
  ('dau-hu-non-sot-ca', 'seed', NULL, 'Đậu hũ non sốt cà chua nấm', 'Silken Tofu in Tomato & Mushroom Sauce', 'dau hu non sot ca chua nam', 'vegetable', NULL, 92.3, 6.2, 5.4, 5.0, 0, 0, 0, 2),
  ('uc-ga-ap-chao-gao-lut', 'seed', NULL, 'Ức gà áp chảo cơm gạo lứt', 'Pan-Seared Chicken Breast with Brown Rice', 'uc ga ap chao com gao lut', 'rice', NULL, 126.3, 11.1, 14.2, 2.4, 0, 0, 0, 2),
  ('salad-uc-ga-trung', 'seed', NULL, 'Salad ức gà nướng & trứng luộc', 'Grilled Chicken & Boiled Egg Salad', 'salad uc ga nuong & trung luoc', 'vegetable', NULL, 100.0, 10.9, 3.8, 4.4, 0, 0, 0, 2),
  ('khoai-lang-trung-luoc', 'seed', NULL, 'Khoai lang mật & 2 trứng gà luộc', 'Steamed Sweet Potato & 2 Boiled Eggs', 'khoai lang mat & 2 trung ga luoc', 'snack', NULL, 119.2, 5.8, 16.2, 3.5, 0, 0, 0, 2),
  ('sua-chua-hy-lap-yen-mach', 'seed', NULL, 'Sữa chua Hy Lạp yến mạch & chuối', 'Greek Yogurt with Oats & Banana', 'sua chua hy lap yen mach & chuoi', 'snack', NULL, 113.0, 7.0, 15.7, 2.2, 0, 0, 0, 2),
  ('chao-yen-mach-uc-ga', 'seed', NULL, 'Cháo yến mạch ức gà nấm hương', 'Savory Chicken & Shiitake Oatmeal Porridge', 'chao yen mach uc ga nam huong', 'soup', NULL, 86.8, 7.1, 10.5, 1.6, 0, 0, 0, 2),
  ('bo-luc-lac-rau-cu', 'seed', NULL, 'Thịt bò lúc lắc rau củ áp chảo', 'Seared Beef Cubes with Bell Peppers & Broccoli', 'thit bo luc lac rau cu ap chao', 'main_dish', NULL, 130.0, 11.3, 3.7, 7.7, 0, 0, 0, 2),
  ('ca-hoi-ap-chao-mang-tay', 'seed', NULL, 'Cá hồi áp chảo măng tây & bông cải', 'Pan-Seared Salmon with Asparagus & Broccoli', 'ca hoi ap chao mang tay & bong cai', 'main_dish', NULL, 143.3, 12.0, 3.0, 9.3, 0, 0, 0, 2),
  ('ca-thu-sot-ca-bong-cai', 'seed', NULL, 'Cá thu áp chảo sốt cà & bông cải xanh', 'Mackerel in Tomato Glaze with Steamed Broccoli', 'ca thu ap chao sot ca & bong cai xanh', 'main_dish', NULL, 124.1, 11.0, 3.4, 7.2, 0, 0, 0, 2),
  ('trung-chien-nam-thit-nac', 'seed', NULL, 'Trứng chiên nấm hương thịt nạc bằm', 'Lean Pork & Mushroom Omelette', 'trung chien nam huong thit nac bam', 'main_dish', NULL, 155.0, 12.0, 3.0, 10.5, 0, 0, 0, 2)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.food_servings (id, food_id, label, grams, is_default, sort_order) VALUES
  ('serving_pho-chay-nam_default', 'pho-chay-nam', 'Tô vừa', 420, TRUE, 1),
  ('serving_bun-rieu-chay_default', 'bun-rieu-chay', 'Tô vừa', 450, TRUE, 1),
  ('serving_com-gao-lut-dau-hu-nam_default', 'com-gao-lut-dau-hu-nam', 'Đĩa vừa', 360, TRUE, 1),
  ('serving_goi-cuon-chay-bo_default', 'goi-cuon-chay-bo', '2 cuốn', 160, TRUE, 1),
  ('serving_dau-hu-non-sot-ca_default', 'dau-hu-non-sot-ca', 'Đĩa', 260, TRUE, 1),
  ('serving_uc-ga-ap-chao-gao-lut_default', 'uc-ga-ap-chao-gao-lut', 'Phần tiêu chuẩn', 380, TRUE, 1),
  ('serving_salad-uc-ga-trung_default', 'salad-uc-ga-trung', 'Tô salad', 320, TRUE, 1),
  ('serving_khoai-lang-trung-luoc_default', 'khoai-lang-trung-luoc', 'Phần sáng', 260, TRUE, 1),
  ('serving_sua-chua-hy-lap-yen-mach_default', 'sua-chua-hy-lap-yen-mach', 'Bát nhỏ', 230, TRUE, 1),
  ('serving_chao-yen-mach-uc-ga_default', 'chao-yen-mach-uc-ga', 'Tô vừa', 380, TRUE, 1),
  ('serving_bo-luc-lac-rau-cu_default', 'bo-luc-lac-rau-cu', 'Đĩa không cơm', 300, TRUE, 1),
  ('serving_ca-hoi-ap-chao-mang-tay_default', 'ca-hoi-ap-chao-mang-tay', 'Phần phi lê', 300, TRUE, 1),
  ('serving_ca-thu-sot-ca-bong-cai_default', 'ca-thu-sot-ca-bong-cai', 'Phần cá & rau', 290, TRUE, 1),
  ('serving_trung-chien-nam-thit-nac_default', 'trung-chien-nam-thit-nac', 'Đĩa 2 trứng', 200, TRUE, 1)
ON CONFLICT (id) DO NOTHING;

-- Earlier seed migrations supplied foods without their standard serving.
INSERT INTO public.food_servings (id, food_id, label, grams, is_default, sort_order)
SELECT 'serving_' || seed.food_id || '_default', seed.food_id, seed.label, seed.grams, TRUE, 1
FROM (VALUES
  ('pho-bo', 'Tô / Bát vừa', 450),
  ('pho-ga', 'Tô / Bát vừa', 420),
  ('bun-bo-hue', 'Tô vừa', 500),
  ('com-tam-suon-bi-cha', 'Đĩa đầy đủ', 400),
  ('banh-mi-thit', 'Ổ vừa', 200),
  ('banh-mi-op-la', 'Ổ vừa', 190),
  ('bun-cha', 'Suất', 450),
  ('goi-cuon', '2 cuốn', 160),
  ('cha-gio', '3 cuốn', 150),
  ('com-ga-xoi-mo', 'Đĩa', 420),
  ('canh-chua-ca', 'Bát canh', 300),
  ('thit-kho-tau', 'Phần 100g kèm 1 trứng', 160),
  ('bo-kho', 'Tô kèm bánh mì', 450),
  ('ca-phe-sua-da', 'Ly', 200)
) AS seed(food_id, label, grams)
WHERE NOT EXISTS (
  SELECT 1 FROM public.food_servings existing
  WHERE existing.food_id = seed.food_id AND existing.is_default AND existing.deleted_at IS NULL
)
ON CONFLICT (id) DO NOTHING;

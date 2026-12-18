-- ==============================================================================
-- FIX: Lookup default food_servings to compute accurate weight_grams & serving_label
-- and derive logged_via from photo_uri inside handle_meal_logs_upsert().
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.handle_meal_logs_upsert()
RETURNS TRIGGER AS $$
DECLARE
  v_meal_id TEXT;
  v_valid_food_id TEXT;
  v_base_grams NUMERIC(7, 2) := 100;
  v_serving_label TEXT := '1 khẩu phần';
  v_weight_grams NUMERIC(7, 2);
  v_logged_via TEXT;
BEGIN
  v_meal_id := 'meal_' || NEW.id;
  v_logged_via := CASE
    WHEN NEW.photo_uri IS NOT NULL AND NEW.photo_uri <> '' THEN 'ai_camera'
    ELSE 'manual'
  END;

  -- 1. Kiểm tra an toàn: chỉ gán food_id nếu món ăn đã tồn tại trong bảng foods
  SELECT id INTO v_valid_food_id FROM public.foods WHERE id = NEW.food_id LIMIT 1;

  IF v_valid_food_id IS NOT NULL THEN
    SELECT grams, label
    INTO v_base_grams, v_serving_label
    FROM public.food_servings
    WHERE food_id = v_valid_food_id
      AND is_default = TRUE
      AND deleted_at IS NULL
    LIMIT 1;

    v_base_grams := COALESCE(v_base_grams, 100);
    v_serving_label := COALESCE(v_serving_label, '1 khẩu phần');
  END IF;

  v_weight_grams := GREATEST(ROUND(COALESCE(NEW.portion_multiplier, 1) * v_base_grams), 1);

  -- 2. Upsert bảng meals
  INSERT INTO public.meals (
    id, user_id, date, logged_at, meal_type, photo_uri, logged_via, created_at, updated_at
  ) VALUES (
    v_meal_id,
    NEW.user_id,
    NEW.date,
    EXTRACT(EPOCH FROM COALESCE(NEW.created_at, NOW())) * 1000,
    NEW.meal_type,
    NEW.photo_uri,
    v_logged_via,
    COALESCE(NEW.created_at, NOW()),
    COALESCE(NEW.updated_at, NOW())
  )
  ON CONFLICT (id) DO UPDATE SET
    meal_type = EXCLUDED.meal_type,
    photo_uri = EXCLUDED.photo_uri,
    logged_via = EXCLUDED.logged_via,
    updated_at = EXCLUDED.updated_at;

  -- 3. Upsert bảng meal_items (dùng v_valid_food_id và v_weight_grams chuẩn theo food_servings)
  INSERT INTO public.meal_items (
    id, meal_id, user_id, food_id, food_name, serving_label, serving_qty,
    weight_grams, calories, protein, carbs, fat, created_at, updated_at
  ) VALUES (
    NEW.id,
    v_meal_id,
    NEW.user_id,
    v_valid_food_id,
    NEW.food_name,
    v_serving_label,
    NEW.portion_multiplier,
    v_weight_grams,
    NEW.calories,
    NEW.protein,
    NEW.carbs,
    NEW.fat,
    COALESCE(NEW.created_at, NOW()),
    COALESCE(NEW.updated_at, NOW())
  )
  ON CONFLICT (id) DO UPDATE SET
    food_id = v_valid_food_id,
    food_name = EXCLUDED.food_name,
    serving_label = EXCLUDED.serving_label,
    serving_qty = EXCLUDED.serving_qty,
    weight_grams = EXCLUDED.weight_grams,
    calories = EXCLUDED.calories,
    protein = EXCLUDED.protein,
    carbs = EXCLUDED.carbs,
    fat = EXCLUDED.fat,
    updated_at = EXCLUDED.updated_at;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Gán lại trigger cho view meal_logs
DROP TRIGGER IF EXISTS trg_meal_logs_upsert ON public.meal_logs;
CREATE TRIGGER trg_meal_logs_upsert
  INSTEAD OF INSERT OR UPDATE ON public.meal_logs
  FOR EACH ROW EXECUTE FUNCTION public.handle_meal_logs_upsert();

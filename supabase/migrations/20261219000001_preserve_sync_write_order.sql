-- Keep the device edit time for conflict resolution and the server receipt time for pull cursors.
ALTER TABLE public.nutrition_goals ADD COLUMN synced_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp();
ALTER TABLE public.water_logs ADD COLUMN synced_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp();
ALTER TABLE public.meal_items ADD COLUMN synced_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp();

CREATE INDEX idx_goals_sync ON public.nutrition_goals (user_id, synced_at, id);
CREATE INDEX idx_water_sync ON public.water_logs (user_id, synced_at, id);
CREATE INDEX idx_meal_items_sync ON public.meal_items (user_id, synced_at, id);

CREATE FUNCTION public.keep_latest_sync_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.updated_at < OLD.updated_at OR NEW IS NOT DISTINCT FROM OLD THEN
      RETURN NULL;
    END IF;
    IF NEW.updated_at = OLD.updated_at THEN
      NEW.updated_at := clock_timestamp();
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.stamp_sync_receipt()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.synced_at := clock_timestamp();
  RETURN NEW;
END;
$$;

DROP TRIGGER set_user_profiles_updated_at ON public.user_profiles;
DROP TRIGGER set_nutrition_goals_updated_at ON public.nutrition_goals;
DROP TRIGGER set_water_logs_updated_at ON public.water_logs;
DROP TRIGGER set_meal_items_updated_at ON public.meal_items;

CREATE TRIGGER keep_latest_profile BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.keep_latest_sync_write();
CREATE TRIGGER keep_latest_goal BEFORE UPDATE ON public.nutrition_goals
  FOR EACH ROW EXECUTE FUNCTION public.keep_latest_sync_write();
CREATE TRIGGER keep_latest_water BEFORE UPDATE ON public.water_logs
  FOR EACH ROW EXECUTE FUNCTION public.keep_latest_sync_write();
CREATE TRIGGER keep_latest_meal_item BEFORE UPDATE ON public.meal_items
  FOR EACH ROW EXECUTE FUNCTION public.keep_latest_sync_write();
CREATE TRIGGER stamp_goal_receipt BEFORE INSERT OR UPDATE ON public.nutrition_goals
  FOR EACH ROW EXECUTE FUNCTION public.stamp_sync_receipt();
CREATE TRIGGER stamp_water_receipt BEFORE INSERT OR UPDATE ON public.water_logs
  FOR EACH ROW EXECUTE FUNCTION public.stamp_sync_receipt();
CREATE TRIGGER stamp_meal_item_receipt BEFORE INSERT OR UPDATE ON public.meal_items
  FOR EACH ROW EXECUTE FUNCTION public.stamp_sync_receipt();

CREATE OR REPLACE VIEW public.meal_logs WITH (security_invoker = true) AS
SELECT
  mi.id, m.user_id, m.date, m.meal_type, COALESCE(mi.food_id, '') AS food_id, mi.food_name,
  COALESCE(mi.serving_qty, 1.0) AS portion_multiplier, mi.calories, mi.protein, mi.carbs,
  mi.fat, m.photo_uri, mi.created_at, mi.updated_at, mi.deleted_at, mi.synced_at, mi.weight_grams
FROM public.meal_items mi
JOIN public.meals m ON mi.meal_id = m.id;

CREATE OR REPLACE FUNCTION public.handle_meal_logs_upsert()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  v_meal_id TEXT := 'meal_' || NEW.id;
  v_food_id TEXT;
  v_base_grams NUMERIC;
  v_serving_label TEXT;
  v_logged_via TEXT := CASE WHEN NULLIF(NEW.photo_uri, '') IS NULL THEN 'manual' ELSE 'ai_camera' END;
BEGIN
  IF NEW.user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Meal log does not belong to the signed-in user' USING ERRCODE = '42501';
  END IF;

  SELECT id INTO v_food_id FROM public.foods WHERE id = NEW.food_id;
  SELECT grams, label INTO v_base_grams, v_serving_label
  FROM public.food_servings
  WHERE food_id = v_food_id AND is_default AND deleted_at IS NULL
  ORDER BY sort_order, id LIMIT 1;

  INSERT INTO public.meals (
    id, user_id, date, logged_at, meal_type, photo_uri, logged_via, created_at, updated_at
  ) VALUES (
    v_meal_id, NEW.user_id, NEW.date, EXTRACT(EPOCH FROM COALESCE(NEW.created_at, NOW())) * 1000,
    NEW.meal_type, NEW.photo_uri, v_logged_via, COALESCE(NEW.created_at, NOW()),
    COALESCE(NEW.updated_at, NOW())
  ) ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.meal_items (
    id, meal_id, user_id, food_id, food_name, serving_label, serving_qty,
    weight_grams, calories, protein, carbs, fat, created_at, updated_at, deleted_at
  ) VALUES (
    NEW.id, v_meal_id, NEW.user_id, v_food_id, NEW.food_name, COALESCE(v_serving_label, '1 khẩu phần'),
    NEW.portion_multiplier, COALESCE(NEW.weight_grams, GREATEST(ROUND(COALESCE(NEW.portion_multiplier, 1) * COALESCE(v_base_grams, 100)), 1)),
    NEW.calories, NEW.protein,
    NEW.carbs, NEW.fat, COALESCE(NEW.created_at, NOW()), COALESCE(NEW.updated_at, NOW()), NEW.deleted_at
  ) ON CONFLICT (id) DO UPDATE SET
    food_id = EXCLUDED.food_id,
    food_name = EXCLUDED.food_name,
    serving_label = EXCLUDED.serving_label,
    serving_qty = EXCLUDED.serving_qty,
    weight_grams = EXCLUDED.weight_grams,
    calories = EXCLUDED.calories,
    protein = EXCLUDED.protein,
    carbs = EXCLUDED.carbs,
    fat = EXCLUDED.fat,
    updated_at = EXCLUDED.updated_at,
    deleted_at = EXCLUDED.deleted_at;

  IF FOUND THEN
    UPDATE public.meals SET date = NEW.date, meal_type = NEW.meal_type, photo_uri = NEW.photo_uri, logged_via = v_logged_via
    WHERE id = v_meal_id AND user_id = NEW.user_id;
  END IF;
  RETURN NEW;
END;
$$;

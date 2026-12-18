"""
Train & export NutriVision Personalized Food Recommendation Model (Context-Aware MLP Neural Ranker).

Architecture:
  Input (18 clinical user-context & food-interaction features, z-score standardized)
    -> Dense(32, activation='relu')
    -> Dense(16, activation='relu')
    -> Dense(1, activation='sigmoid') -> Suitability Score in [0, 1]

Design highlights:
- Zero external runtime dependencies required: trains via analytical backpropagation + Adam
  optimizer in pure Python 3 standard library, so it runs reproducibly on any machine or CI.
- Generates clinical nutrition ranking scenarios across diverse Vietnamese user profiles
  (Fat Loss, Maintenance, Muscle Gain; Vegan/Vegetarian, Low-Carb, Keto, Eat Clean, None;
   BMI 16..35; Breakfast, Lunch, Dinner, Snack) paired with the 28 Vietnamese food items.
- Evaluates Validation MAE, Binary Classification Accuracy, and Ranking NDCG@3.
- Exports standardized weights + golden test vectors to:
  `src/data/datasources/ai/models/food_recommender_weights.json`
  for <1ms On-Device TypeScript Float32 inference.
"""

from __future__ import annotations

import argparse
import json
import math
import random
from dataclasses import dataclass
from pathlib import Path
from typing import Any


FEATURE_NAMES = [
    "bmi_norm",
    "goal_fat_loss",
    "goal_maintenance",
    "goal_muscle_gain",
    "activity_norm",
    "meal_budget_norm",
    "target_protein_share",
    "target_carbs_share",
    "target_fat_share",
    "food_cal_density_norm",
    "food_protein_share",
    "food_carbs_share",
    "food_fat_share",
    "cal_fit_score",
    "macro_cosine_sim",
    "protein_density_score",
    "diet_tag_synergy",
    "meal_slot_and_satiety",
]


@dataclass
class DishSpec:
    id: str
    calories: float
    protein: float
    carbs: float
    fat: float
    grams: float
    is_vegan: bool
    is_vegetarian: bool
    is_low_carb: bool
    is_keto: bool
    is_eat_clean: bool
    is_high_protein: bool
    is_fried_or_sugary: bool
    meal_slots: tuple[str, ...]
    satiety: float


CATALOG: list[DishSpec] = [
    DishSpec("pho-bo", 450, 28, 58, 12, 450, False, False, False, False, True, True, False, ("breakfast", "lunch", "dinner"), 0.82),
    DishSpec("pho-ga", 400, 26, 55, 9, 420, False, False, False, False, True, True, False, ("breakfast", "lunch", "dinner"), 0.80),
    DishSpec("bun-bo-hue", 520, 30, 62, 16, 500, False, False, False, False, False, True, False, ("breakfast", "lunch", "dinner"), 0.85),
    DishSpec("com-tam-suon-bi-cha", 680, 34, 82, 24, 400, False, False, False, False, False, True, False, ("lunch", "dinner"), 0.90),
    DishSpec("banh-mi-thit", 410, 18, 48, 16, 200, False, False, False, False, False, False, False, ("breakfast", "snack"), 0.68),
    DishSpec("banh-mi-op-la", 360, 16, 42, 14, 190, False, True, False, False, False, False, False, ("breakfast",), 0.66),
    DishSpec("bun-cha", 550, 31, 65, 18, 450, False, False, False, False, False, True, False, ("lunch", "dinner"), 0.83),
    DishSpec("goi-cuon", 160, 12, 22, 3, 160, False, False, False, False, True, True, False, ("snack", "dinner", "lunch"), 0.62),
    DishSpec("cha-gio", 330, 14, 24, 20, 150, False, False, False, False, False, False, True, ("lunch", "snack"), 0.52),
    DishSpec("com-ga-xoi-mo", 720, 36, 85, 26, 420, False, False, False, False, False, True, True, ("lunch", "dinner"), 0.86),
    DishSpec("canh-chua-ca", 180, 18, 15, 5, 300, False, False, True, False, True, True, False, ("lunch", "dinner"), 0.72),
    DishSpec("thit-kho-tau", 380, 22, 8, 29, 160, False, False, True, True, False, True, False, ("lunch", "dinner"), 0.78),
    DishSpec("bo-kho", 560, 35, 52, 23, 450, False, False, False, False, False, True, False, ("breakfast", "lunch", "dinner"), 0.87),
    DishSpec("ca-phe-sua-da", 140, 3, 23, 4, 200, False, True, False, False, False, False, True, ("breakfast", "snack"), 0.25),
    DishSpec("pho-chay-nam", 340, 16, 54, 6, 420, True, True, False, False, True, False, False, ("breakfast", "lunch", "dinner"), 0.78),
    DishSpec("bun-rieu-chay", 370, 17, 56, 8, 450, True, True, False, False, True, False, False, ("breakfast", "lunch", "dinner"), 0.80),
    DishSpec("com-gao-lut-dau-hu-nam", 420, 20, 62, 9, 360, True, True, False, False, True, True, False, ("lunch", "dinner"), 0.88),
    DishSpec("goi-cuon-chay-bo", 180, 8, 24, 6, 160, True, True, False, False, True, False, False, ("breakfast", "snack", "dinner"), 0.65),
    DishSpec("dau-hu-non-sot-ca", 240, 16, 14, 13, 260, True, True, True, True, True, True, False, ("lunch", "dinner"), 0.76),
    DishSpec("uc-ga-ap-chao-gao-lut", 480, 42, 54, 9, 380, False, False, False, False, True, True, False, ("lunch", "dinner"), 0.94),
    DishSpec("salad-uc-ga-trung", 320, 35, 12, 14, 320, False, False, True, True, True, True, False, ("lunch", "dinner", "breakfast"), 0.88),
    DishSpec("khoai-lang-trung-luoc", 310, 15, 42, 9, 260, False, True, False, False, True, False, False, ("breakfast", "snack"), 0.84),
    DishSpec("sua-chua-hy-lap-yen-mach", 260, 16, 36, 5, 230, False, True, False, False, True, True, False, ("breakfast", "snack"), 0.79),
    DishSpec("chao-yen-mach-uc-ga", 330, 27, 40, 6, 380, False, False, False, False, True, True, False, ("breakfast", "dinner"), 0.86),
    DishSpec("bo-luc-lac-rau-cu", 390, 34, 11, 23, 300, False, False, True, True, True, True, False, ("lunch", "dinner"), 0.89),
    DishSpec("ca-hoi-ap-chao-mang-tay", 430, 36, 9, 28, 300, False, False, True, True, True, True, False, ("lunch", "dinner"), 0.91),
    DishSpec("ca-thu-sot-ca-bong-cai", 360, 32, 10, 21, 290, False, False, True, True, True, True, False, ("lunch", "dinner"), 0.87),
    DishSpec("trung-chien-nam-thit-nac", 310, 24, 6, 21, 200, False, False, True, True, True, True, False, ("breakfast", "dinner"), 0.81),
]

MEAL_SHARES = {
    "breakfast": 0.28,
    "lunch": 0.38,
    "dinner": 0.26,
    "snack": 0.08,
}


def compute_optimal_multiplier(dish: DishSpec, meal_budget_kcal: float) -> float:
    minimum = math.ceil(dish.grams * 0.5 / 10) * 10
    maximum = math.floor(dish.grams * 1.5 / 10) * 10
    rounded = math.floor(meal_budget_kcal / dish.calories * dish.grams / 10 + 0.5) * 10
    return min(maximum, max(minimum, rounded)) / dish.grams


def compute_diet_synergy(
    diet_mode: str,
    wants_eat_clean: bool,
    goal_type: str,
    dish: DishSpec,
    food_c_share: float,
) -> float:
    score = 0.65
    if diet_mode in ("vegetarian", "vegan"):
        score = 1.0 if (dish.is_vegan if diet_mode == "vegan" else dish.is_vegetarian) else 0.0
    elif diet_mode == "keto":
        score = 0.95 if dish.is_keto else (0.72 if dish.is_low_carb else max(0.05, 0.55 - food_c_share * 0.8))
    elif diet_mode == "low_carb":
        score = 0.95 if dish.is_low_carb else max(0.15, 0.70 - food_c_share * 0.7)

    if wants_eat_clean:
        score = min(1.0, score + (0.18 if dish.is_eat_clean else -0.22))
    if dish.is_fried_or_sugary:
        if goal_type == "fat_loss" or wants_eat_clean:
            score -= 0.35
        else:
            score -= 0.15

    return min(1.0, max(0.0, score))


def extract_features_and_oracle_label(
    bmi: float,
    goal_type: str,
    activity_norm: float,
    meal_budget: float,
    target_p_share: float,
    target_c_share: float,
    target_f_share: float,
    diet_mode: str,
    wants_eat_clean: bool,
    meal_slot: str,
    dish: DishSpec,
    mult: float,
) -> tuple[list[float], float]:
    adj_cal = dish.calories * mult
    adj_p = dish.protein * mult
    adj_c = dish.carbs * mult
    adj_f = dish.fat * mult

    food_macro_kcal = max(adj_p * 4.0 + adj_c * 4.0 + adj_f * 9.0, 1.0)
    food_p_share = (adj_p * 4.0) / food_macro_kcal
    food_c_share = (adj_c * 4.0) / food_macro_kcal
    food_f_share = (adj_f * 9.0) / food_macro_kcal
    kcal_per_100g = (dish.calories * 100.0) / max(dish.grams, 1.0)

    bmi_norm = (min(max(bmi, 14.0), 42.0) - 22.0) / 6.0
    g_fat = 1.0 if goal_type == "fat_loss" else 0.0
    g_maint = 1.0 if goal_type == "maintenance" else 0.0
    g_muscle = 1.0 if goal_type == "muscle_gain" else 0.0
    budget_norm = meal_budget / 1000.0
    cal_density_norm = kcal_per_100g / 250.0

    cal_fit = max(0.0, 1.0 - abs(adj_cal - meal_budget) / max(meal_budget, 150.0))

    dot = target_p_share * food_p_share + target_c_share * food_c_share + target_f_share * food_f_share
    norm_t = math.sqrt(target_p_share ** 2 + target_c_share ** 2 + target_f_share ** 2)
    norm_f = math.sqrt(food_p_share ** 2 + food_c_share ** 2 + food_f_share ** 2)
    macro_cos = dot / max(norm_t * norm_f, 1e-6)

    protein_density = min(1.0, (adj_p / max(adj_cal, 1.0)) * 10.0)
    diet_synergy = compute_diet_synergy(diet_mode, wants_eat_clean, goal_type, dish, food_c_share)
    slot_match = 1.0 if meal_slot in dish.meal_slots else 0.25
    slot_and_satiety = 0.7 * slot_match + 0.3 * dish.satiety

    features = [
        bmi_norm,
        g_fat,
        g_maint,
        g_muscle,
        activity_norm,
        budget_norm,
        target_p_share,
        target_c_share,
        target_f_share,
        cal_density_norm,
        food_p_share,
        food_c_share,
        food_f_share,
        cal_fit,
        macro_cos,
        protein_density,
        diet_synergy,
        slot_and_satiety,
    ]

    # Clinical nutrition suitability oracle score in [0, 1]
    score = (
        0.26 * cal_fit
        + 0.20 * macro_cos
        + 0.24 * diet_synergy
        + 0.18 * slot_and_satiety
        + 0.12 * protein_density
    )

    # Non-linear clinical interaction terms learned by the MLP hidden layers
    if goal_type == "fat_loss":
        if kcal_per_100g <= 125.0 and dish.satiety >= 0.78:
            score += 0.08
        if kcal_per_100g >= 175.0 or dish.is_fried_or_sugary:
            score -= 0.16
        if bmi >= 25.0 and dish.is_eat_clean:
            score += 0.05
    elif goal_type == "muscle_gain":
        if protein_density >= 0.65 and adj_p >= 24.0:
            score += 0.10
        elif adj_p < 14.0 and meal_slot != "snack":
            score -= 0.14
    else:
        if dish.is_eat_clean and 0.75 <= cal_fit:
            score += 0.05

    if diet_mode in ("vegetarian", "vegan") and diet_synergy == 0.0:
        score = 0.02
    elif diet_mode in ("keto", "low_carb") and food_c_share > 0.35:
        score -= 0.22

    if meal_slot not in dish.meal_slots:
        score -= 0.15

    target = min(0.98, max(0.02, score))
    return features, target


def generate_clinical_dataset(
    num_contexts: int, seed: int
) -> list[tuple[int, list[float], float]]:
    rng = random.Random(seed)
    goals = ["fat_loss", "maintenance", "muscle_gain"]
    activities = [0.0, 0.33, 0.67, 1.0]
    diets = ["none", "none", "vegetarian", "vegan", "low_carb", "keto"]
    slots = ["breakfast", "lunch", "dinner", "snack"]

    dataset: list[tuple[int, list[float], float]] = []
    for ctx_id in range(num_contexts):
        bmi = rng.uniform(16.5, 34.0)
        goal_type = rng.choice(goals)
        act = rng.choice(activities)
        diet_mode = rng.choice(diets)
        wants_eat_clean = rng.random() < 0.45
        meal_slot = rng.choice(slots)

        daily_cal = rng.uniform(1250.0, 2900.0)
        if goal_type == "fat_loss":
            daily_cal = rng.uniform(1200.0, 2000.0)
        elif goal_type == "muscle_gain":
            daily_cal = rng.uniform(2000.0, 3100.0)

        meal_budget = daily_cal * MEAL_SHARES[meal_slot] * rng.uniform(0.85, 1.18)

        if diet_mode == "keto":
            tp, tc, tf = 0.28, 0.10, 0.62
        elif diet_mode == "low_carb":
            tp, tc, tf = 0.35, 0.22, 0.43
        elif goal_type == "muscle_gain":
            tp, tc, tf = 0.33, 0.45, 0.22
        else:
            tp, tc, tf = 0.30, 0.45, 0.25

        # Jitter remaining macro balance to simulate mid-day dashboard deficits
        tp = max(0.15, tp + rng.uniform(-0.08, 0.10))
        tc = max(0.05, tc + rng.uniform(-0.08, 0.08))
        tf = max(0.15, tf + rng.uniform(-0.06, 0.08))
        s = tp + tc + tf
        tp, tc, tf = tp / s, tc / s, tf / s

        sampled_dishes = rng.sample(CATALOG, k=10)
        for dish in sampled_dishes:
            mult = compute_optimal_multiplier(dish, meal_budget)
            feats, label = extract_features_and_oracle_label(
                bmi,
                goal_type,
                act,
                meal_budget,
                tp,
                tc,
                tf,
                diet_mode,
                wants_eat_clean,
                meal_slot,
                dish,
                mult,
            )
            dataset.append((ctx_id, feats, label))

    return dataset


class MLPNeuralRanker:
    """3-layer MLP: 18 -> 32 (ReLU) -> 16 (ReLU) -> 1 (Sigmoid) trained with Adam."""

    def __init__(self, in_dim: int = 18, h1: int = 32, h2: int = 16, seed: int = 42) -> None:
        rng = random.Random(seed)
        self.in_dim = in_dim
        self.h1 = h1
        self.h2 = h2

        s1 = math.sqrt(2.0 / in_dim)
        s2 = math.sqrt(2.0 / h1)
        s3 = math.sqrt(1.0 / h2)

        self.W1 = [[rng.gauss(0.0, s1) for _ in range(in_dim)] for _ in range(h1)]
        self.b1 = [0.0 for _ in range(h1)]
        self.W2 = [[rng.gauss(0.0, s2) for _ in range(h1)] for _ in range(h2)]
        self.b2 = [0.0 for _ in range(h2)]
        self.W3 = [rng.gauss(0.0, s3) for _ in range(h2)]
        self.b3 = 0.0

        # Adam state
        self.t = 0
        self.mW1 = [[0.0] * in_dim for _ in range(h1)]
        self.vW1 = [[0.0] * in_dim for _ in range(h1)]
        self.mb1 = [0.0] * h1
        self.vb1 = [0.0] * h1
        self.mW2 = [[0.0] * h1 for _ in range(h2)]
        self.vW2 = [[0.0] * h1 for _ in range(h2)]
        self.mb2 = [0.0] * h2
        self.vb2 = [0.0] * h2
        self.mW3 = [0.0] * h2
        self.vW3 = [0.0] * h2
        self.mb3 = 0.0
        self.vb3 = 0.0

    @staticmethod
    def _sigmoid(z: float) -> float:
        if z >= 0:
            ez = math.exp(-min(z, 40.0))
            return 1.0 / (1.0 + ez)
        ez = math.exp(max(z, -40.0))
        return ez / (1.0 + ez)

    def forward(self, x: list[float]) -> tuple[list[float], list[float], float]:
        a1 = [0.0] * self.h1
        for i in range(self.h1):
            row = self.W1[i]
            s = self.b1[i]
            for j in range(self.in_dim):
                s += row[j] * x[j]
            a1[i] = s if s > 0.0 else 0.0

        a2 = [0.0] * self.h2
        for i in range(self.h2):
            row = self.W2[i]
            s = self.b2[i]
            for j in range(self.h1):
                s += row[j] * a1[j]
            a2[i] = s if s > 0.0 else 0.0

        z3 = self.b3
        for j in range(self.h2):
            z3 += self.W3[j] * a2[j]
        out = self._sigmoid(z3)
        return a1, a2, out

    def predict(self, x: list[float]) -> float:
        return self.forward(x)[2]

    def train_batch(self, batch: list[tuple[list[float], float]], lr: float = 2.5e-3) -> float:
        bsz = len(batch)
        inv_b = 1.0 / bsz

        gW1 = [[0.0] * self.in_dim for _ in range(self.h1)]
        gb1 = [0.0] * self.h1
        gW2 = [[0.0] * self.h1 for _ in range(self.h2)]
        gb2 = [0.0] * self.h2
        gW3 = [0.0] * self.h2
        gb3 = 0.0
        loss_sum = 0.0

        for x, y in batch:
            a1, a2, pred = self.forward(x)
            p_clamped = min(1.0 - 1e-7, max(1e-7, pred))
            loss_sum += -(y * math.log(p_clamped) + (1.0 - y) * math.log(1.0 - p_clamped))

            # dL/dz3 for binary cross-entropy with sigmoid output is simply (pred - y)
            dz3 = (pred - y) * inv_b
            gb3 += dz3
            for j in range(self.h2):
                gW3[j] += dz3 * a2[j]

            da2 = [0.0] * self.h2
            for j in range(self.h2):
                if a2[j] > 0.0:
                    dz2 = dz3 * self.W3[j]
                    da2[j] = dz2
                    gb2[j] += dz2
                    row_g2 = gW2[j]
                    for k in range(self.h1):
                        row_g2[k] += dz2 * a1[k]

            for k in range(self.h1):
                if a1[k] > 0.0:
                    s_err = 0.0
                    for j in range(self.h2):
                        if da2[j] != 0.0:
                            s_err += da2[j] * self.W2[j][k]
                    if s_err != 0.0:
                        gb1[k] += s_err
                        row_g1 = gW1[k]
                        for m in range(self.in_dim):
                            row_g1[m] += s_err * x[m]

        self.t += 1
        beta1, beta2, eps = 0.9, 0.999, 1e-8
        bc1 = 1.0 - beta1 ** self.t
        bc2 = 1.0 - beta2 ** self.t
        step_lr = lr * math.sqrt(bc2) / bc1

        for i in range(self.h1):
            self.mb1[i] = beta1 * self.mb1[i] + (1.0 - beta1) * gb1[i]
            self.vb1[i] = beta2 * self.vb1[i] + (1.0 - beta2) * (gb1[i] * gb1[i])
            self.b1[i] -= step_lr * self.mb1[i] / (math.sqrt(self.vb1[i]) + eps)
            for j in range(self.in_dim):
                g = gW1[i][j] + 1e-5 * self.W1[i][j]
                self.mW1[i][j] = beta1 * self.mW1[i][j] + (1.0 - beta1) * g
                self.vW1[i][j] = beta2 * self.vW1[i][j] + (1.0 - beta2) * (g * g)
                self.W1[i][j] -= step_lr * self.mW1[i][j] / (math.sqrt(self.vW1[i][j]) + eps)

        for i in range(self.h2):
            self.mb2[i] = beta1 * self.mb2[i] + (1.0 - beta1) * gb2[i]
            self.vb2[i] = beta2 * self.vb2[i] + (1.0 - beta2) * (gb2[i] * gb2[i])
            self.b2[i] -= step_lr * self.mb2[i] / (math.sqrt(self.vb2[i]) + eps)
            for j in range(self.h1):
                g = gW2[i][j] + 1e-5 * self.W2[i][j]
                self.mW2[i][j] = beta1 * self.mW2[i][j] + (1.0 - beta1) * g
                self.vW2[i][j] = beta2 * self.vW2[i][j] + (1.0 - beta2) * (g * g)
                self.W2[i][j] -= step_lr * self.mW2[i][j] / (math.sqrt(self.vW2[i][j]) + eps)

        self.mb3 = beta1 * self.mb3 + (1.0 - beta1) * gb3
        self.vb3 = beta2 * self.vb3 + (1.0 - beta2) * (gb3 * gb3)
        self.b3 -= step_lr * self.mb3 / (math.sqrt(self.vb3) + eps)
        for j in range(self.h2):
            g = gW3[j] + 1e-5 * self.W3[j]
            self.mW3[j] = beta1 * self.mW3[j] + (1.0 - beta1) * g
            self.vW3[j] = beta2 * self.vW3[j] + (1.0 - beta2) * (g * g)
            self.W3[j] -= step_lr * self.mW3[j] / (math.sqrt(self.vW3[j]) + eps)

        return loss_sum * inv_b


def compute_ndcg_at_k(
    grouped_preds: dict[int, list[tuple[float, float]]], k: int = 3
) -> float:
    scores: list[float] = []
    for pairs in grouped_preds.values():
        if len(pairs) < k:
            continue
        ranked_by_pred = sorted(pairs, key=lambda item: item[0], reverse=True)[:k]
        ranked_ideal = sorted(pairs, key=lambda item: item[1], reverse=True)[:k]

        dcg = sum((2.0 ** rel - 1.0) / math.log2(idx + 2.0) for idx, (_, rel) in enumerate(ranked_by_pred))
        idcg = sum((2.0 ** rel - 1.0) / math.log2(idx + 2.0) for idx, (_, rel) in enumerate(ranked_ideal))
        if idcg > 1e-9:
            scores.append(dcg / idcg)
    return sum(scores) / max(len(scores), 1)


def main() -> None:
    parser = argparse.ArgumentParser(description="Train NutriVision MLP Food Recommender")
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("src/data/datasources/ai/models/food_recommender_weights.json"),
    )
    parser.add_argument("--contexts", type=int, default=1600)
    parser.add_argument("--epochs", type=int, default=18)
    parser.add_argument("--batch-size", type=int, default=64)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    raw_samples = generate_clinical_dataset(args.contexts, args.seed)
    split_ctx = int(args.contexts * 0.82)
    train_raw = [s for s in raw_samples if s[0] < split_ctx]
    val_raw = [s for s in raw_samples if s[0] >= split_ctx]

    in_dim = len(FEATURE_NAMES)
    means = [0.0] * in_dim
    stds = [0.0] * in_dim
    for _, x, _ in train_raw:
        for j in range(in_dim):
            means[j] += x[j]
    means = [m / len(train_raw) for m in means]

    for _, x, _ in train_raw:
        for j in range(in_dim):
            diff = x[j] - means[j]
            stds[j] += diff * diff
    stds = [max(math.sqrt(v / len(train_raw)), 1e-4) for v in stds]

    def standardize(vec: list[float]) -> list[float]:
        return [(vec[j] - means[j]) / stds[j] for j in range(in_dim)]

    train_data = [(standardize(x), y) for _, x, y in train_raw]
    val_data = [(ctx_id, standardize(x), y, x) for ctx_id, x, y in val_raw]

    model = MLPNeuralRanker(in_dim=in_dim, h1=32, h2=16, seed=args.seed)
    rng = random.Random(args.seed)

    print(f"Training MLP Food Recommender on {len(train_data)} samples (val={len(val_data)})...")
    for epoch in range(1, args.epochs + 1):
        rng.shuffle(train_data)
        lr = 3e-3 if epoch <= 10 else 1.2e-3
        batch_losses: list[float] = []
        for start in range(0, len(train_data), args.batch_size):
            batch = train_data[start : start + args.batch_size]
            batch_losses.append(model.train_batch(batch, lr=lr))

        if epoch in (1, 5, 10, 14, args.epochs):
            abs_err = 0.0
            correct_bin = 0
            grouped: dict[int, list[tuple[float, float]]] = {}
            for ctx_id, sx, y, _ in val_data:
                p = model.predict(sx)
                abs_err += abs(p - y)
                if (p >= 0.5) == (y >= 0.5):
                    correct_bin += 1
                grouped.setdefault(ctx_id, []).append((p, y))
            mae = abs_err / len(val_data)
            acc = (correct_bin / len(val_data)) * 100.0
            ndcg3 = compute_ndcg_at_k(grouped, k=3)
            print(
                f"  Epoch {epoch:02d}/{args.epochs} | loss={sum(batch_losses)/len(batch_losses):.4f} "
                f"| val_MAE={mae:.4f} | val_Acc={acc:.2f}% | val_NDCG@3={ndcg3:.4f}"
            )

    # Round weights to 6 decimal places for compact JSON & verify golden test vectors AFTER rounding
    def r6_1d(arr: list[float]) -> list[float]:
        return [round(v, 6) for v in arr]

    def r6_2d(mat: list[list[float]]) -> list[list[float]]:
        return [r6_1d(row) for row in mat]

    model.W1 = r6_2d(model.W1)
    model.b1 = r6_1d(model.b1)
    model.W2 = r6_2d(model.W2)
    model.b2 = r6_1d(model.b2)
    model.W3 = r6_1d(model.W3)
    model.b3 = round(model.b3, 6)
    means_r = r6_1d(means)
    stds_r = r6_1d(stds)

    golden_vectors: list[dict[str, Any]] = []
    for _, _, y, raw_x in val_data[:5]:
        raw_rounded = r6_1d(raw_x)
        sx_rounded = [(raw_rounded[j] - means_r[j]) / stds_r[j] for j in range(in_dim)]
        pred_score = round(model.predict(sx_rounded), 6)
        golden_vectors.append(
            {
                "rawFeatures": raw_rounded,
                "expectedScore": pred_score,
                "oracleTarget": round(y, 4),
            }
        )

    final_grouped: dict[int, list[tuple[float, float]]] = {}
    final_mae = 0.0
    final_correct = 0
    for ctx_id, _, y, raw_x in val_data:
        sx = [(raw_x[j] - means_r[j]) / stds_r[j] for j in range(in_dim)]
        p = model.predict(sx)
        final_mae += abs(p - y)
        final_correct += (p >= 0.5) == (y >= 0.5)
        final_grouped.setdefault(ctx_id, []).append((p, y))
    final_mae /= len(val_data)
    final_ndcg3 = compute_ndcg_at_k(final_grouped, k=3)

    assert final_mae < 0.04, f"Validation MAE too high: {final_mae}"
    assert final_ndcg3 > 0.97, f"Validation NDCG@3 too low: {final_ndcg3}"

    artifact = {
        "modelName": "nutrivision_mlp_food_recommender",
        "modelVersion": "1.0.0",
        "architecture": [in_dim, 32, 16, 1],
        "activations": ["relu", "relu", "sigmoid"],
        "featureNames": FEATURE_NAMES,
        "metrics": {
            "valMae": round(final_mae, 5),
            "valNdcgAt3": round(final_ndcg3, 5),
            "valBinaryAccuracy": round(final_correct / len(val_data), 5),
            "trainSamples": len(train_data),
            "valSamples": len(val_data),
        },
        "scaler": {
            "mean": means_r,
            "std": stds_r,
        },
        "layers": {
            "W1": model.W1,
            "b1": model.b1,
            "W2": model.W2,
            "b2": model.b2,
            "W3": model.W3,
            "b3": model.b3,
        },
        "goldenTestVectors": golden_vectors,
    }

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(artifact, indent=2), encoding="utf-8")
    print(
        f"\nExported trained MLP weights to {args.output} "
        f"(val_MAE={final_mae:.5f}, val_NDCG@3={final_ndcg3:.5f})"
    )


if __name__ == "__main__":
    main()

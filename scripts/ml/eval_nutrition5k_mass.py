"""
Go/No-Go Experiment: Nutrition5k Single-Task Mass (grams) Regression on Vietnamese Dishes.

Scope by design:
- Predicts ONLY total dish mass (grams) using MAE loss. Calories & macros are NEVER taken from regression;
  NutriVision calculates nutrition strictly from the local Vietnamese food nutrition table.
- Persists z-score label normalization (mean / std) in nutrition5k_stats.json so denormalization
  cannot be silently omitted.
- Evaluates on 20-30 real weighed Vietnamese dish photos (45 deg vs 90 deg overhead) and prints a
  clear GO / NO-GO decision (GO iff MAPE <= 25% and MAE <= 100g).
"""

from __future__ import annotations

import argparse
import csv
import json
from collections import defaultdict
from pathlib import Path

import numpy as np
import tensorflow as tf


IMAGE_SIZE = 224
GO_MAX_MAPE_PCT = 25.0
GO_MAX_MAE_GRAMS = 100.0


def preprocess_image_file(image_path: str) -> np.ndarray:
    """
    Matches NutriVision preprocessing: RGB, center-crop 1:1, bilinear resize 224x224,
    float32 in [0, 255] for MobileNetV3Large(include_preprocessing=True).
    """
    raw = tf.io.read_file(image_path)
    img = tf.io.decode_image(raw, channels=3, expand_animations=False)
    shape = tf.shape(img)
    crop_size = tf.minimum(shape[0], shape[1])
    offset_h = (shape[0] - crop_size) // 2
    offset_w = (shape[1] - crop_size) // 2
    cropped = tf.image.crop_to_bounding_box(img, offset_h, offset_w, crop_size, crop_size)
    resized = tf.image.resize(cropped, [IMAGE_SIZE, IMAGE_SIZE], method=tf.image.ResizeMethod.BILINEAR)
    return tf.cast(resized, tf.float32).numpy()


def read_mass_csv(csv_path: Path, base_dir: Path | None = None) -> list[dict[str, str]]:
    with csv_path.open("r", encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    if not rows:
        raise ValueError(f"CSV file is empty: {csv_path}")
    for row in rows:
        p = Path(row["image_path"])
        if base_dir is not None and not p.is_absolute():
            row["image_path"] = str(base_dir / p)
    return rows


def build_mass_regressor() -> tf.keras.Model:
    inputs = tf.keras.Input(shape=(IMAGE_SIZE, IMAGE_SIZE, 3), dtype=tf.float32)
    backbone = tf.keras.applications.MobileNetV3Large(
        input_shape=(IMAGE_SIZE, IMAGE_SIZE, 3),
        include_top=False,
        include_preprocessing=True,
        weights="imagenet",
    )
    x = backbone(inputs)
    x = tf.keras.layers.GlobalAveragePooling2D()(x)
    x = tf.keras.layers.Dropout(0.2)(x)
    x = tf.keras.layers.Dense(128, activation="relu")(x)
    outputs = tf.keras.layers.Dense(1, activation="linear", dtype="float32")(x)
    return tf.keras.Model(inputs=inputs, outputs=outputs, name="nutrition5k_mass_mobilenetv3")


def train_mass_model(
    train_csv: Path,
    images_dir: Path | None,
    output_dir: Path,
    epochs: int,
    batch_size: int,
) -> tuple[Path, Path]:
    output_dir.mkdir(parents=True, exist_ok=True)
    rows = read_mass_csv(train_csv, images_dir)

    images = np.stack([preprocess_image_file(r["image_path"]) for r in rows], axis=0)
    masses = np.array([float(r["true_mass_g"]) for r in rows], dtype=np.float32)

    mean_g = float(np.mean(masses))
    std_g = float(np.std(masses))
    if std_g <= 1e-6:
        raise ValueError("Standard deviation of training masses is too small.")

    y_norm = (masses - mean_g) / std_g
    stats_path = output_dir / "nutrition5k_stats.json"
    stats_path.write_text(
        json.dumps({"target": "mass_grams", "mean": mean_g, "std": std_g}, indent=2),
        encoding="utf-8",
    )

    model = build_mass_regressor()
    model.compile(
        optimizer=tf.keras.optimizers.Adam(learning_rate=3e-4),
        loss="mae",
        metrics=["mae"],
    )

    val_split = 0.15 if len(images) >= 20 else 0.0
    model.fit(images, y_norm, batch_size=batch_size, epochs=epochs, validation_split=val_split)

    model_path = output_dir / "nutrition5k_mass.keras"
    model.save(model_path)
    print(f"Saved mass model to {model_path} and label stats to {stats_path}")
    return model_path, stats_path


def evaluate_go_nogo(
    eval_csv: Path,
    images_dir: Path | None,
    model_path: Path,
    stats_path: Path,
) -> None:
    stats = json.loads(stats_path.read_text(encoding="utf-8"))
    mean_g = float(stats["mean"])
    std_g = float(stats["std"])

    model = tf.keras.models.load_model(model_path)
    rows = read_mass_csv(eval_csv, images_dir)

    abs_errors: list[float] = []
    pct_errors: list[float] = []
    by_angle: dict[str, list[tuple[float, float]]] = defaultdict(list)

    for row in rows:
        true_mass = float(row["true_mass_g"])
        if true_mass <= 0:
            raise ValueError(f"true_mass_g must be > 0, got {true_mass} for {row['image_path']}")
        angle = row.get("angle", "unknown").strip() or "unknown"

        img = np.expand_dims(preprocess_image_file(row["image_path"]), axis=0)
        pred_norm = float(model.predict(img, verbose=0)[0][0])
        pred_mass = max(pred_norm * std_g + mean_g, 0.0)

        abs_err = abs(pred_mass - true_mass)
        pct_err = (abs_err / true_mass) * 100.0
        abs_errors.append(abs_err)
        pct_errors.append(pct_err)
        by_angle[angle].append((abs_err, pct_err))

    overall_mae = float(np.mean(abs_errors))
    overall_mape = float(np.mean(pct_errors))

    print(f"\n=== Evaluation on {len(rows)} Vietnamese dishes ===")
    print(f"Overall MAE : {overall_mae:.2f} g (threshold <= {GO_MAX_MAE_GRAMS:.1f} g)")
    print(f"Overall MAPE: {overall_mape:.2f}% (threshold <= {GO_MAX_MAPE_PCT:.1f}%)")

    for angle, errs in sorted(by_angle.items()):
        a_mae = float(np.mean([e[0] for e in errs]))
        a_mape = float(np.mean([e[1] for e in errs]))
        print(f"  Angle [{angle}] (n={len(errs)}): MAE={a_mae:.2f} g | MAPE={a_mape:.2f}%")

    is_go = overall_mape <= GO_MAX_MAPE_PCT and overall_mae <= GO_MAX_MAE_GRAMS
    if is_go:
        print("\nDECISION: GO — Mass error is within threshold. Keep Nutrition5k mass branch only.")
    else:
        print(
            "\nDECISION: NO-GO — Domain shift error exceeds threshold. "
            "Drop Nutrition5k and keep default SQLite serving + PortionSlider."
        )


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Train & Go/No-Go evaluate Nutrition5k mass regressor")
    parser.add_argument("--train-csv", type=Path, help="Optional CSV: image_path,true_mass_g")
    parser.add_argument("--eval-csv", type=Path, help="Evaluation CSV: image_path,true_mass_g,angle")
    parser.add_argument("--images-dir", type=Path, default=None)
    parser.add_argument("--output-dir", type=Path, default=Path("outputs/nutrition5k_mass"))
    parser.add_argument("--model", type=Path, help="Existing .keras model path when running eval only")
    parser.add_argument("--stats", type=Path, help="Existing nutrition5k_stats.json path")
    parser.add_argument("--epochs", type=int, default=15)
    parser.add_argument("--batch-size", type=int, default=32)
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    model_path = args.model
    stats_path = args.stats

    if args.train_csv:
        model_path, stats_path = train_mass_model(
            args.train_csv, args.images_dir, args.output_dir, args.epochs, args.batch_size
        )

    if args.eval_csv:
        if not model_path or not stats_path:
            raise ValueError("--eval-csv requires --train-csv or both --model and --stats")
        evaluate_go_nogo(args.eval_csv, args.images_dir, model_path, stats_path)

    if not args.train_csv and not args.eval_csv:
        raise ValueError("Provide at least --train-csv or --eval-csv")


if __name__ == "__main__":
    main()

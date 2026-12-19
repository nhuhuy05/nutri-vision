"""
Train & export EfficientNetV2B0 / MobileNetV3Large Keras -> food_classifier.tflite
(float16 weights, float32 I/O) for NutriVision v2.0.0:
  - 40 food classes + 1 other_unknown class = 41 raw logit outputs
  - Temperature Scaling (fitted on validation NLL)
  - Free-Energy OOD rejection threshold (calibrated on held-out OOD negatives)

Preprocessing contract (MUST match TypeScript ImagePreprocessor):
  - Color space: RGB
  - Crop: center-crop 1:1 (square of min(height, width))
  - Resize: bilinear to 224x224
  - Range & dtype: float32 in [0, 255] (include_preprocessing=True inside backbone!)
  - Output: raw float32 logits [1, 41]
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import numpy as np
import tensorflow as tf


IMAGE_SIZE = 224
DEFAULT_LABELS_PATH = Path("src/data/datasources/ai/labels.vi.json")
UNKNOWN_CLASS_ID = "other_unknown"
VALID_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}


def load_label_classes(labels_path: Path) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    manifest = json.loads(labels_path.read_text(encoding="utf-8"))
    classes = sorted(manifest["classes"], key=lambda item: item["index"])
    expected_indices = list(range(len(classes)))
    actual_indices = [item["index"] for item in classes]
    if actual_indices != expected_indices:
        raise ValueError(
            f"Label indices must be contiguous 0..{len(classes) - 1}, got {actual_indices}"
        )
    return manifest, classes


def center_crop_and_resize(image_tensor: tf.Tensor, target_size: int = IMAGE_SIZE) -> tf.Tensor:
    shape = tf.shape(image_tensor)
    height = shape[0]
    width = shape[1]
    crop_size = tf.minimum(height, width)
    offset_h = (height - crop_size) // 2
    offset_w = (width - crop_size) // 2
    cropped = tf.image.crop_to_bounding_box(
        image_tensor, offset_h, offset_w, crop_size, crop_size
    )
    resized = tf.image.resize(
        cropped, [target_size, target_size], method=tf.image.ResizeMethod.BILINEAR
    )
    return tf.cast(resized, tf.float32)


def load_and_preprocess_path(path: tf.Tensor, label: tf.Tensor) -> tuple[tf.Tensor, tf.Tensor]:
    raw_bytes = tf.io.read_file(path)
    decoded = tf.io.decode_image(raw_bytes, channels=3, expand_animations=False)
    decoded.set_shape([None, None, 3])
    return center_crop_and_resize(decoded, IMAGE_SIZE), label


def load_for_train_path(path: tf.Tensor, label: tf.Tensor) -> tuple[tf.Tensor, tf.Tensor]:
    raw_bytes = tf.io.read_file(path)
    decoded = tf.io.decode_image(raw_bytes, channels=3, expand_animations=False)
    decoded.set_shape([None, None, 3])
    # Slightly larger canvas so random crop jitter mimics mobile camera framing
    return center_crop_and_resize(decoded, 256), label


def discover_class_samples(
    data_dir: Path, class_ids: list[str]
) -> tuple[list[str], list[int]]:
    paths: list[str] = []
    labels: list[int] = []
    missing_dirs = [cid for cid in class_ids if not (data_dir / cid).is_dir()]
    if missing_dirs:
        raise FileNotFoundError(
            f"Missing class subdirectories under {data_dir}: {missing_dirs}"
        )
    for idx, cid in enumerate(class_ids):
        class_dir = data_dir / cid
        class_files = sorted(
            str(p)
            for p in class_dir.rglob("*")
            if p.is_file() and p.suffix.lower() in VALID_EXTS
        )
        if not class_files:
            raise ValueError(f"No images found in class directory: {class_dir}")
        paths.extend(class_files)
        labels.extend([idx] * len(class_files))
    return paths, labels


def compute_class_weights(train_labels: list[int], num_classes: int) -> dict[int, float]:
    counts = np.bincount(np.array(train_labels, dtype=np.int32), minlength=num_classes).astype(np.float64)
    total = float(counts.sum())
    weights: dict[int, float] = {}
    for idx in range(num_classes):
        if counts[idx] <= 0:
            weights[idx] = 1.0
        else:
            raw_w = total / (num_classes * counts[idx])
            weights[idx] = float(np.clip(raw_w, 0.5, 3.0))
    return weights


def build_datasets_from_lists(
    train_paths: list[str],
    train_labels: list[int],
    val_paths: list[str],
    val_labels: list[int],
    num_classes: int,
    batch_size: int,
    seed: int,
) -> tuple[tf.data.Dataset, tf.data.Dataset]:
    autotune = tf.data.AUTOTUNE

    def augment_and_encode(image: tf.Tensor, label: tf.Tensor) -> tuple[tf.Tensor, tf.Tensor]:
        image = tf.image.random_crop(image, size=[IMAGE_SIZE, IMAGE_SIZE, 3])
        image = tf.image.random_flip_left_right(image)
        image = tf.image.random_brightness(image, max_delta=18.0)
        image = tf.image.random_contrast(image, lower=0.88, upper=1.12)
        image = tf.clip_by_value(image, 0.0, 255.0)
        return image, tf.one_hot(label, depth=num_classes, dtype=tf.float32)

    def encode_val(image: tf.Tensor, label: tf.Tensor) -> tuple[tf.Tensor, tf.Tensor]:
        return image, tf.one_hot(label, depth=num_classes, dtype=tf.float32)

    train_ds = (
        tf.data.Dataset.from_tensor_slices((train_paths, train_labels))
        .shuffle(len(train_paths), seed=seed)
        .map(load_for_train_path, num_parallel_calls=autotune)
        .map(augment_and_encode, num_parallel_calls=autotune)
        .batch(batch_size)
        .prefetch(autotune)
    )

    val_ds = (
        tf.data.Dataset.from_tensor_slices((val_paths, val_labels))
        .map(load_and_preprocess_path, num_parallel_calls=autotune)
        .map(encode_val, num_parallel_calls=autotune)
        .batch(batch_size)
        .prefetch(autotune)
    )

    return train_ds, val_ds


def build_classifier_model(
    num_classes: int, backbone_name: str
) -> tuple[tf.keras.Model, tf.keras.Model]:
    inputs = tf.keras.Input(shape=(IMAGE_SIZE, IMAGE_SIZE, 3), dtype=tf.float32, name="image")

    if backbone_name == "efficientnetv2b0":
        backbone = tf.keras.applications.EfficientNetV2B0(
            input_shape=(IMAGE_SIZE, IMAGE_SIZE, 3),
            include_top=False,
            include_preprocessing=True,
            weights="imagenet",
        )
        model_name = "nutrivision_food_effnetv2b0_v2"
    elif backbone_name == "mobilenetv3large":
        backbone = tf.keras.applications.MobileNetV3Large(
            input_shape=(IMAGE_SIZE, IMAGE_SIZE, 3),
            include_top=False,
            include_preprocessing=True,
            weights="imagenet",
        )
        model_name = "nutrivision_food_mobilenetv3_v2"
    else:
        raise ValueError(f"Unsupported backbone: {backbone_name}")

    backbone.trainable = False
    x = backbone(inputs, training=False)
    x = tf.keras.layers.GlobalAveragePooling2D()(x)
    x = tf.keras.layers.Dropout(0.3)(x)
    # Output raw float32 logits so TFLiteEngine can apply Temperature Scaling + Free-Energy OOD rejection
    logits = tf.keras.layers.Dense(
        num_classes, activation=None, name="logits", dtype="float32"
    )(x)

    model = tf.keras.Model(inputs=inputs, outputs=logits, name=model_name)
    return model, backbone


def softmax_np(logits: np.ndarray, temperature: float = 1.0) -> np.ndarray:
    scaled = logits / max(temperature, 1e-3)
    shifted = scaled - np.max(scaled, axis=-1, keepdims=True)
    exps = np.exp(shifted)
    return exps / np.sum(exps, axis=-1, keepdims=True)


def food_energy_np(logits: np.ndarray, unknown_idx: int) -> np.ndarray:
    if unknown_idx >= 0:
        mask = np.ones(logits.shape[-1], dtype=bool)
        mask[unknown_idx] = False
        food_logits = logits[..., mask]
    else:
        food_logits = logits
    max_l = np.max(food_logits, axis=-1)
    return -(max_l + np.log(np.sum(np.exp(food_logits - max_l[..., None]), axis=-1)))


def fit_temperature(val_logits: np.ndarray, val_labels: np.ndarray) -> float:
    def nll(temp: float) -> float:
        probs = softmax_np(val_logits, temp)
        chosen = np.clip(probs[np.arange(len(val_labels)), val_labels], 1e-12, 1.0)
        return float(-np.mean(np.log(chosen)))

    # Coarse grid search over [0.5, 4.0]
    grid = np.linspace(0.5, 4.0, 71)
    losses = [nll(float(t)) for t in grid]
    best_idx = int(np.argmin(losses))
    lo = float(grid[max(0, best_idx - 1)])
    hi = float(grid[min(len(grid) - 1, best_idx + 1)])

    # Golden-section refinement (zero SciPy dependency)
    phi = (5.0 ** 0.5 - 1.0) / 2.0
    c = hi - phi * (hi - lo)
    d = lo + phi * (hi - lo)
    fc, fd = nll(c), nll(d)
    for _ in range(24):
        if fc < fd:
            hi, d, fd = d, c, fc
            c = hi - phi * (hi - lo)
            fc = nll(c)
        else:
            lo, c, fc = c, d, fd
            d = lo + phi * (hi - lo)
            fd = nll(d)
    return round((lo + hi) / 2.0, 4)


def predict_paths_logits(model: tf.keras.Model, paths: list[str], batch_size: int) -> np.ndarray:
    if not paths:
        return np.zeros((0, model.output_shape[-1]), dtype=np.float32)
    dummy = [0] * len(paths)
    ds = (
        tf.data.Dataset.from_tensor_slices((paths, dummy))
        .map(load_and_preprocess_path, num_parallel_calls=tf.data.AUTOTUNE)
        .map(lambda img, _: img, num_parallel_calls=tf.data.AUTOTUNE)
        .batch(batch_size)
        .prefetch(tf.data.AUTOTUNE)
    )
    return model.predict(ds, verbose=0).astype(np.float32)


def calibrate_and_evaluate(
    model: tf.keras.Model,
    val_paths: list[str],
    val_labels: list[int],
    ood_paths: list[str],
    classes: list[dict[str, Any]],
    batch_size: int,
) -> tuple[dict[str, Any], dict[str, Any]]:
    val_labels_arr = np.array(val_labels, dtype=np.int32)
    unknown_idx = next((c["index"] for c in classes if c["id"] == UNKNOWN_CLASS_ID), -1)

    val_logits = predict_paths_logits(model, val_paths, batch_size)
    temperature = fit_temperature(val_logits, val_labels_arr)
    val_probs = softmax_np(val_logits, temperature)
    val_energies = food_energy_np(val_logits, unknown_idx)

    val_preds = np.argmax(val_probs, axis=-1)
    overall_acc = float(np.mean(val_preds == val_labels_arr))

    food_mask = val_labels_arr != unknown_idx
    food_labels = val_labels_arr[food_mask]
    food_preds = val_preds[food_mask]
    food_probs = val_probs[food_mask]
    food_energies = val_energies[food_mask]
    food_top1_acc = float(np.mean(food_preds == food_labels))

    # Build combined OOD evaluation logits: held-out OOD dir + val other_unknown
    unk_val_mask = val_labels_arr == unknown_idx
    ood_holdout_logits = predict_paths_logits(model, ood_paths, batch_size)
    if np.any(unk_val_mask):
        combined_ood_logits = (
            np.vstack([ood_holdout_logits, val_logits[unk_val_mask]])
            if len(ood_holdout_logits) > 0
            else val_logits[unk_val_mask]
        )
    else:
        combined_ood_logits = ood_holdout_logits

    min_confidence = 0.45
    max_unknown_prob = 0.35
    min_margin = 0.08

    # Choose maxEnergy from correctly classified in-distribution food images (95th percentile)
    correct_food_mask = food_preds == food_labels
    ref_energies = food_energies[correct_food_mask] if np.any(correct_food_mask) else food_energies
    max_energy = round(float(np.percentile(ref_energies, 95)), 3)

    def apply_gates(logits_arr: np.ndarray, threshold_energy: float) -> np.ndarray:
        """Returns boolean array True when sample is ACCEPTED as a known food."""
        probs = softmax_np(logits_arr, temperature)
        energies = food_energy_np(logits_arr, unknown_idx)
        top_overall = np.argmax(probs, axis=-1)
        unk_p = probs[:, unknown_idx] if unknown_idx >= 0 else np.zeros(len(probs))

        if unknown_idx >= 0:
            food_only_probs = probs.copy()
            food_only_probs[:, unknown_idx] = -1.0
        else:
            food_only_probs = probs

        sorted_p = np.sort(food_only_probs, axis=-1)
        top1_p = sorted_p[:, -1]
        top2_p = sorted_p[:, -2] if sorted_p.shape[-1] > 1 else np.zeros_like(top1_p)
        margin = top1_p - top2_p

        rejected = (
            ((unknown_idx >= 0) & (top_overall == unknown_idx))
            | ((unknown_idx >= 0) & (unk_p >= max_unknown_prob))
            | (energies > threshold_energy)
            | (top1_p < min_confidence)
            | ((top1_p < 0.65) & (margin < min_margin))
        )
        return ~rejected

    in_dist_pass = float(np.mean(apply_gates(val_logits[food_mask], max_energy)))
    if len(combined_ood_logits) > 0:
        ood_accepted = apply_gates(combined_ood_logits, max_energy)
        ood_rejection_rate = float(1.0 - np.mean(ood_accepted))
    else:
        ood_rejection_rate = 0.0

    # Per-class accuracy for key dishes
    per_class_acc: dict[str, float] = {}
    for c in classes:
        idx = c["index"]
        cmask = val_labels_arr == idx
        if np.any(cmask):
            per_class_acc[c["id"]] = round(float(np.mean(val_preds[cmask] == idx)), 4)

    calibration = {
        "temperature": temperature,
        "minConfidence": min_confidence,
        "maxUnknownProb": max_unknown_prob,
        "maxEnergy": max_energy,
        "minMargin": min_margin,
        "unknownClassIndex": unknown_idx,
    }

    metrics = {
        "val_overall_acc": round(overall_acc, 4),
        "val_food_top1_acc": round(food_top1_acc, 4),
        "in_dist_pass_rate": round(in_dist_pass, 4),
        "ood_rejection_rate": round(ood_rejection_rate, 4),
        "ood_eval_count": int(len(combined_ood_logits)),
        "food_val_count": int(len(food_labels)),
        "calibration": calibration,
        "energy_stats": {
            "in_dist_p50": round(float(np.percentile(food_energies, 50)), 3),
            "in_dist_p95": round(float(np.percentile(food_energies, 95)), 3),
            "ood_p10": round(float(np.percentile(food_energy_np(combined_ood_logits, unknown_idx), 10)), 3) if len(combined_ood_logits) else None,
            "ood_p50": round(float(np.percentile(food_energy_np(combined_ood_logits, unknown_idx), 50)), 3) if len(combined_ood_logits) else None,
        },
        "per_class_acc": per_class_acc,
    }

    print(
        f"\n=== CALIBRATION & EVAL ===\n"
        f"val_food_top1_acc={food_top1_acc:.4f}, val_overall_acc={overall_acc:.4f}\n"
        f"in_dist_pass_rate={in_dist_pass:.4f}, ood_rejection_rate={ood_rejection_rate:.4f} (n={len(combined_ood_logits)})\n"
        f"temperature={temperature}, maxEnergy={max_energy}"
    )
    return calibration, metrics


def export_float16_tflite(keras_model: tf.keras.Model, output_path: Path) -> None:
    converter = tf.lite.TFLiteConverter.from_keras_model(keras_model)
    converter.optimizations = [tf.lite.Optimize.DEFAULT]
    converter.target_spec.supported_types = [tf.float16]
    tflite_bytes = converter.convert()
    output_path.write_bytes(tflite_bytes)
    print(f"Exported {output_path} ({len(tflite_bytes) / (1024 * 1024):.2f} MB)")


def verify_tflite_against_keras(
    keras_model: tf.keras.Model,
    tflite_path: Path,
    val_paths: list[str],
    num_classes: int,
    calibration: dict[str, Any],
    golden_path: Path,
) -> None:
    interpreter = tf.lite.Interpreter(model_path=str(tflite_path))
    interpreter.allocate_tensors()

    input_details = interpreter.get_input_details()
    output_details = interpreter.get_output_details()

    assert list(input_details[0]["shape"]) == [1, IMAGE_SIZE, IMAGE_SIZE, 3], input_details[0]["shape"]
    assert input_details[0]["dtype"] == np.float32, input_details[0]["dtype"]
    assert list(output_details[0]["shape"]) == [1, num_classes], output_details[0]["shape"]
    assert output_details[0]["dtype"] == np.float32, output_details[0]["dtype"]

    samples: list[tuple[str, np.ndarray]] = []
    solid_rgb = np.full((1, IMAGE_SIZE, IMAGE_SIZE, 3), [128.0, 64.0, 200.0], dtype=np.float32)
    samples.append(("solid_128_64_200", solid_rgb))

    for p in val_paths[:10]:
        img_tensor, _ = load_and_preprocess_path(tf.constant(p), tf.constant(0))
        samples.append((Path(p).name, np.expand_dims(img_tensor.numpy(), axis=0)))

    temperature = float(calibration["temperature"])
    unknown_idx = int(calibration["unknownClassIndex"])
    max_energy = float(calibration["maxEnergy"])

    max_logit_diff = 0.0
    max_prob_diff = 0.0
    top1_matches = 0
    golden_vectors: list[dict[str, Any]] = []

    for name, batch_input in samples:
        keras_logits = keras_model.predict(batch_input, verbose=0)[0]
        interpreter.set_tensor(input_details[0]["index"], batch_input)
        interpreter.invoke()
        tflite_logits = interpreter.get_tensor(output_details[0]["index"])[0]

        keras_probs = softmax_np(keras_logits, temperature)
        tflite_probs = softmax_np(tflite_logits, temperature)

        max_logit_diff = max(max_logit_diff, float(np.max(np.abs(keras_logits - tflite_logits))))
        max_prob_diff = max(max_prob_diff, float(np.max(np.abs(keras_probs - tflite_probs))))
        if int(np.argmax(keras_probs)) == int(np.argmax(tflite_probs)):
            top1_matches += 1

        if len(golden_vectors) < 3:
            energy_val = float(food_energy_np(tflite_logits[None, :], unknown_idx)[0])
            top_idx = int(np.argmax(tflite_probs))
            top_prob = float(tflite_probs[top_idx])
            unk_prob = float(tflite_probs[unknown_idx]) if unknown_idx >= 0 else 0.0
            rejected = bool(
                (unknown_idx >= 0 and top_idx == unknown_idx)
                or (unknown_idx >= 0 and unk_prob >= calibration["maxUnknownProb"])
                or energy_val > max_energy
                or top_prob < calibration["minConfidence"]
            )
            golden_vectors.append(
                {
                    "sample": name,
                    "top1Index": top_idx,
                    "top1Prob": round(top_prob, 6),
                    "unknownProb": round(unk_prob, 6),
                    "energy": round(energy_val, 4),
                    "rejected": rejected,
                    "logits": [round(float(v), 5) for v in tflite_logits],
                    "probabilities": [round(float(v), 6) for v in tflite_probs],
                }
            )

    top1_ratio = top1_matches / len(samples)
    print(
        f"Verification over {len(samples)} samples -> "
        f"max_logit_diff={max_logit_diff:.5f}, max_prob_diff={max_prob_diff:.6f}, "
        f"top1_match={top1_ratio * 100:.1f}%"
    )
    assert max_prob_diff < 2e-2, f"Float16 prob drift too high: {max_prob_diff}"
    assert max_logit_diff < 0.25, f"Float16 logit drift too high: {max_logit_diff}"
    assert top1_ratio == 1.0, f"Top-1 mismatch between Keras and TFLite: {top1_ratio}"

    golden_path.write_text(json.dumps(golden_vectors, indent=2), encoding="utf-8")
    print(f"Saved golden test vectors to {golden_path}")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Train & export NutriVision v2 TFLite food classifier")
    parser.add_argument("--data-dir", type=Path, default=None, help="Single folder (auto-split into train/val)")
    parser.add_argument("--train-dir", type=Path, default=None, help="Pre-split train folder")
    parser.add_argument("--val-dir", type=Path, default=None, help="Pre-split val folder")
    parser.add_argument("--ood-dir", type=Path, default=None, help="Held-out OOD evaluation folder")
    parser.add_argument("--labels-json", type=Path, default=DEFAULT_LABELS_PATH)
    parser.add_argument("--output-dir", type=Path, default=Path("outputs/vn_food_classifier_v2"))
    parser.add_argument("--backbone", choices=["efficientnetv2b0", "mobilenetv3large"], default="efficientnetv2b0")
    parser.add_argument("--epochs-head", type=int, default=6)
    parser.add_argument("--epochs-ft", type=int, default=14)
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument("--val-split", type=float, default=0.2)
    parser.add_argument("--seed", type=int, default=42)
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    tf.keras.utils.set_random_seed(args.seed)
    args.output_dir.mkdir(parents=True, exist_ok=True)

    manifest, classes = load_label_classes(args.labels_json)
    class_ids = [c["id"] for c in classes]
    print(f"Loaded {len(class_ids)} classes from {args.labels_json} (backbone={args.backbone})")

    if args.train_dir and args.val_dir:
        train_paths, train_labels = discover_class_samples(args.train_dir, class_ids)
        val_paths, val_labels = discover_class_samples(args.val_dir, class_ids)
    elif args.data_dir:
        all_paths, all_labels = discover_class_samples(args.data_dir, class_ids)
        rng = np.random.default_rng(args.seed)
        perm = rng.permutation(len(all_paths))
        all_paths = [all_paths[i] for i in perm]
        all_labels = [all_labels[i] for i in perm]
        val_count = max(1, int(len(all_paths) * args.val_split))
        val_paths, train_paths = all_paths[:val_count], all_paths[val_count:]
        val_labels, train_labels = all_labels[:val_count], all_labels[val_count:]
    else:
        raise ValueError("Provide either (--train-dir and --val-dir) or --data-dir")

    ood_paths: list[str] = []
    if args.ood_dir and args.ood_dir.is_dir():
        ood_paths = sorted(
            str(p) for p in args.ood_dir.rglob("*") if p.is_file() and p.suffix.lower() in VALID_EXTS
        )

    print(f"Samples -> train={len(train_paths)}, val={len(val_paths)}, ood_holdout={len(ood_paths)}")

    class_weight = compute_class_weights(train_labels, len(class_ids))
    train_ds, val_ds = build_datasets_from_lists(
        train_paths, train_labels, val_paths, val_labels,
        len(class_ids), args.batch_size, args.seed,
    )

    model, backbone = build_classifier_model(len(class_ids), args.backbone)
    keras_path = args.output_dir / "best_model.keras"
    loss_fn = tf.keras.losses.CategoricalCrossentropy(from_logits=True, label_smoothing=0.05)

    callbacks = [
        tf.keras.callbacks.ModelCheckpoint(
            str(keras_path), monitor="val_accuracy", save_best_only=True, mode="max"
        ),
        tf.keras.callbacks.EarlyStopping(
            monitor="val_accuracy", patience=4, restore_best_weights=True
        ),
    ]

    # Stage 1: Head warmup
    model.compile(
        optimizer=tf.keras.optimizers.Adam(learning_rate=1e-3),
        loss=loss_fn,
        metrics=["accuracy"],
    )
    model.fit(
        train_ds,
        validation_data=val_ds,
        epochs=args.epochs_head,
        class_weight=class_weight,
        callbacks=callbacks,
    )

    # Stage 2: Fine-tune top 60 backbone layers with cosine decay
    backbone.trainable = True
    for layer in backbone.layers[:-60]:
        layer.trainable = False

    steps_per_epoch = max(1, (len(train_paths) + args.batch_size - 1) // args.batch_size)
    lr_schedule = tf.keras.optimizers.schedules.CosineDecay(
        initial_learning_rate=1e-4,
        decay_steps=steps_per_epoch * max(1, args.epochs_ft),
        alpha=0.01,
    )
    model.compile(
        optimizer=tf.keras.optimizers.Adam(learning_rate=lr_schedule),
        loss=loss_fn,
        metrics=["accuracy"],
    )
    model.fit(
        train_ds,
        validation_data=val_ds,
        epochs=args.epochs_ft,
        class_weight=class_weight,
        callbacks=callbacks,
    )

    best_model = tf.keras.models.load_model(keras_path)
    calibration, metrics = calibrate_and_evaluate(
        best_model, val_paths, val_labels, ood_paths, classes, args.batch_size
    )

    tflite_path = args.output_dir / "food_classifier.tflite"
    golden_path = args.output_dir / "golden_test_vectors.json"
    metrics_path = args.output_dir / "metrics_v2.json"
    out_labels_path = args.output_dir / "labels.vi.json"

    export_float16_tflite(best_model, tflite_path)
    verify_tflite_against_keras(
        best_model, tflite_path, val_paths, len(class_ids), calibration, golden_path
    )

    manifest["backbone"] = "EfficientNetV2B0" if args.backbone == "efficientnetv2b0" else "MobileNetV3Large"
    manifest["preprocessing"]["outputActivation"] = "logits"
    manifest["calibration"] = calibration
    out_labels_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    metrics_path.write_text(json.dumps(metrics, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Saved calibrated manifest to {out_labels_path} and metrics to {metrics_path}")


if __name__ == "__main__":
    main()

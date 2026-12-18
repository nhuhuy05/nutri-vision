"""
Train & export MobileNetV3Large Keras -> food_classifier.tflite (float16 weights, float32 I/O)
for NutriVision (14 Vietnamese dishes matching src/data/datasources/ai/labels.vi.json).

Preprocessing contract (MUST match TypeScript ImagePreprocessor):
- Color space: RGB
- Crop: center-crop 1:1 (square of min(height, width))
- Resize: bilinear to 224x224
- Range & dtype: float32 in [0, 255] (include_preprocessing=True inside MobileNetV3Large!)
- Output: Softmax probabilities [1, 14], float32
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


def preprocess_image_tensor(image_tensor: tf.Tensor) -> tf.Tensor:
    """
    Center-crop 1:1 then bilinear resize to 224x224.
    Keeps pixel range in [0, 255] float32 because MobileNetV3Large(include_preprocessing=True)
    already embeds Rescaling(1/127.5, offset=-1).
    """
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
        cropped, [IMAGE_SIZE, IMAGE_SIZE], method=tf.image.ResizeMethod.BILINEAR
    )
    return tf.cast(resized, tf.float32)


def load_and_preprocess_path(path: tf.Tensor, label: tf.Tensor) -> tuple[tf.Tensor, tf.Tensor]:
    raw_bytes = tf.io.read_file(path)
    decoded = tf.io.decode_image(raw_bytes, channels=3, expand_animations=False)
    decoded.set_shape([None, None, 3])
    processed = preprocess_image_tensor(decoded)
    return processed, label


def discover_dataset_samples(
    data_dir: Path, class_ids: list[str]
) -> tuple[list[str], list[int]]:
    valid_exts = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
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
            if p.is_file() and p.suffix.lower() in valid_exts
        )
        if not class_files:
            raise ValueError(f"No images found in class directory: {class_dir}")
        paths.extend(class_files)
        labels.extend([idx] * len(class_files))

    return paths, labels


def build_datasets(
    data_dir: Path,
    class_ids: list[str],
    batch_size: int,
    val_split: float,
    seed: int,
) -> tuple[tf.data.Dataset, tf.data.Dataset, list[str]]:
    paths, labels = discover_dataset_samples(data_dir, class_ids)
    rng = np.random.default_rng(seed)
    perm = rng.permutation(len(paths))
    paths = [paths[i] for i in perm]
    labels = [labels[i] for i in perm]

    val_count = max(1, int(len(paths) * val_split))
    val_paths, train_paths = paths[:val_count], paths[val_count:]
    val_labels, train_labels = labels[:val_count], labels[val_count:]

    autotune = tf.data.AUTOTUNE

    def augment(image: tf.Tensor, label: tf.Tensor) -> tuple[tf.Tensor, tf.Tensor]:
        image = tf.image.random_flip_left_right(image)
        image = tf.image.random_brightness(image, max_delta=15.0)
        image = tf.clip_by_value(image, 0.0, 255.0)
        return image, label

    train_ds = (
        tf.data.Dataset.from_tensor_slices((train_paths, train_labels))
        .shuffle(len(train_paths), seed=seed)
        .map(load_and_preprocess_path, num_parallel_calls=autotune)
        .map(augment, num_parallel_calls=autotune)
        .batch(batch_size)
        .prefetch(autotune)
    )

    val_ds = (
        tf.data.Dataset.from_tensor_slices((val_paths, val_labels))
        .map(load_and_preprocess_path, num_parallel_calls=autotune)
        .batch(batch_size)
        .prefetch(autotune)
    )

    return train_ds, val_ds, val_paths


def build_mobilenetv3_model(num_classes: int) -> tuple[tf.keras.Model, tf.keras.Model]:
    inputs = tf.keras.Input(shape=(IMAGE_SIZE, IMAGE_SIZE, 3), dtype=tf.float32, name="image")
    backbone = tf.keras.applications.MobileNetV3Large(
        input_shape=(IMAGE_SIZE, IMAGE_SIZE, 3),
        include_top=False,
        include_preprocessing=True,
        weights="imagenet",
    )
    backbone.trainable = False

    x = backbone(inputs, training=False)
    x = tf.keras.layers.GlobalAveragePooling2D()(x)
    x = tf.keras.layers.Dropout(0.2)(x)
    outputs = tf.keras.layers.Dense(num_classes, activation="softmax", dtype="float32")(x)

    model = tf.keras.Model(inputs=inputs, outputs=outputs, name="nutrivision_vn_food_mobilenetv3")
    return model, backbone


def export_float16_tflite(keras_model: tf.keras.Model, output_path: Path) -> None:
    converter = tf.lite.TFLiteConverter.from_keras_model(keras_model)
    converter.optimizations = [tf.lite.Optimize.DEFAULT]
    converter.target_spec.supported_types = [tf.float16]
    # Keep float32 I/O tensors (602,112 bytes input) so JS/TS sends Float32Array directly.
    tflite_bytes = converter.convert()
    output_path.write_bytes(tflite_bytes)
    print(f"Exported {output_path} ({len(tflite_bytes) / (1024 * 1024):.2f} MB)")


def verify_tflite_against_keras(
    keras_model: tf.keras.Model,
    tflite_path: Path,
    val_paths: list[str],
    num_classes: int,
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

    # Deterministic solid-color vector for cross-checking TypeScript preprocessing later
    solid_rgb = np.full((1, IMAGE_SIZE, IMAGE_SIZE, 3), [128.0, 64.0, 200.0], dtype=np.float32)
    samples.append(("solid_128_64_200", solid_rgb))

    for p in val_paths[:10]:
        img_tensor, _ = load_and_preprocess_path(tf.constant(p), tf.constant(0))
        samples.append((Path(p).name, np.expand_dims(img_tensor.numpy(), axis=0)))

    max_diff = 0.0
    top1_matches = 0
    golden_vectors: list[dict[str, Any]] = []

    for name, batch_input in samples:
        keras_probs = keras_model.predict(batch_input, verbose=0)[0]

        interpreter.set_tensor(input_details[0]["index"], batch_input)
        interpreter.invoke()
        tflite_probs = interpreter.get_tensor(output_details[0]["index"])[0]

        diff = float(np.max(np.abs(keras_probs - tflite_probs)))
        max_diff = max(max_diff, diff)
        if int(np.argmax(keras_probs)) == int(np.argmax(tflite_probs)):
            top1_matches += 1

        if len(golden_vectors) < 3:
            golden_vectors.append(
                {
                    "sample": name,
                    "top1Index": int(np.argmax(tflite_probs)),
                    "top1Prob": float(np.max(tflite_probs)),
                    "probabilities": [round(float(v), 6) for v in tflite_probs],
                }
            )

    top1_ratio = top1_matches / len(samples)
    print(
        f"Verification over {len(samples)} samples -> "
        f"max_abs_diff={max_diff:.6f}, top1_match={top1_ratio * 100:.1f}%"
    )
    assert max_diff < 1e-2, f"Float16 drift too high: {max_diff}"
    assert top1_ratio == 1.0, f"Top-1 mismatch between Keras and TFLite: {top1_ratio}"

    golden_path.write_text(json.dumps(golden_vectors, indent=2), encoding="utf-8")
    print(f"Saved golden test vectors to {golden_path}")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Train & export MobileNetV3Large VN food classifier")
    parser.add_argument("--data-dir", type=Path, required=True, help="Root folder containing 14 class subfolders")
    parser.add_argument("--labels-json", type=Path, default=DEFAULT_LABELS_PATH)
    parser.add_argument("--output-dir", type=Path, default=Path("outputs/vn_food_classifier"))
    parser.add_argument("--epochs-head", type=int, default=8)
    parser.add_argument("--epochs-ft", type=int, default=12)
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument("--val-split", type=float, default=0.2)
    parser.add_argument("--seed", type=int, default=42)
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    args.output_dir.mkdir(parents=True, exist_ok=True)

    _, classes = load_label_classes(args.labels_json)
    class_ids = [c["id"] for c in classes]
    print(f"Loaded {len(class_ids)} classes from {args.labels_json}: {class_ids}")

    train_ds, val_ds, val_paths = build_datasets(
        args.data_dir, class_ids, args.batch_size, args.val_split, args.seed
    )

    model, backbone = build_mobilenetv3_model(len(class_ids))
    keras_path = args.output_dir / "best_model.keras"
    callbacks = [
        tf.keras.callbacks.ModelCheckpoint(
            str(keras_path), monitor="val_accuracy", save_best_only=True, mode="max"
        ),
        tf.keras.callbacks.EarlyStopping(
            monitor="val_accuracy", patience=4, restore_best_weights=True
        ),
    ]

    # Stage 1: Train classification head
    model.compile(
        optimizer=tf.keras.optimizers.Adam(learning_rate=1e-3),
        loss="sparse_categorical_crossentropy",
        metrics=["accuracy"],
    )
    model.fit(train_ds, validation_data=val_ds, epochs=args.epochs_head, callbacks=callbacks)

    # Stage 2: Fine-tune top backbone layers
    backbone.trainable = True
    for layer in backbone.layers[:-30]:
        layer.trainable = False

    model.compile(
        optimizer=tf.keras.optimizers.Adam(learning_rate=1e-4),
        loss="sparse_categorical_crossentropy",
        metrics=["accuracy"],
    )
    model.fit(train_ds, validation_data=val_ds, epochs=args.epochs_ft, callbacks=callbacks)

    best_model = tf.keras.models.load_model(keras_path)
    tflite_path = args.output_dir / "food_classifier.tflite"
    golden_path = args.output_dir / "golden_test_vectors.json"

    export_float16_tflite(best_model, tflite_path)
    verify_tflite_against_keras(best_model, tflite_path, val_paths, len(class_ids), golden_path)


if __name__ == "__main__":
    main()

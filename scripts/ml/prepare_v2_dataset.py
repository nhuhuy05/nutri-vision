"""
Build NutriVision v2.0.0 dataset (40 food classes + 1 other_unknown + OOD holdout)
on local/Colab disk from Hugging Face datasets:
  - jeandeanny/vn-food-combined-2026 (30 Vietnamese dishes + unused VN dishes for OOD)
  - ethz/food101 (10 popular/fast-food/Asian dishes + unused dishes for OOD)
  - clane9/imagenet-100 (non-food real photos for OOD)
  - Programmatic synthetic non-food negatives (solid, gradient, stripes, UI-like blocks)

All images are center-cropped 1:1, converted to RGB, and resized to 256x256 JPEG (q=92)
so training can apply random crop 256->224 jitter while validation matches center-crop 224.
"""

from __future__ import annotations

import argparse
import io
import json
import random
from collections import defaultdict
from pathlib import Path

import numpy as np
from datasets import load_dataset
from PIL import Image, ImageDraw

SAVE_SIZE = 256
JPEG_QUALITY = 92

VN_CLASS_MAP: dict[str, str] = {
    "pho": "pho-bo",
    "bun-bo-hue": "bun-bo-hue",
    "com-tam": "com-tam-suon-bi-cha",
    "banh-mi": "banh-mi-thit",
    "bun-cha": "bun-cha",
    "goi-cuon": "goi-cuon",
    "com-ga-xoi-mo": "com-ga-xoi-mo",
    "canh-chua": "canh-chua-ca",
    "thit-kho-tau": "thit-kho-tau",
    "bo-kho": "bo-kho",
    "banh-xeo": "banh-xeo",
    "bun-dau-mam-tom": "bun-dau-mam-tom",
    "hu-tieu": "hu-tieu",
    "bun-rieu": "bun-rieu",
    "bun-thit-nuong": "bun-thit-nuong",
    "banh-cuon": "banh-cuon",
    "banh-bao": "banh-bao",
    "banh-canh": "banh-canh",
    "banh-khot": "banh-khot",
    "banh-trang-nuong": "banh-trang-nuong",
    "mi-quang": "mi-quang",
    "cao-lau": "cao-lau",
    "chao-long": "chao-long",
    "com-chien": "com-chien",
    "com-rang-dua-bo": "com-chien",
    "xoi-xeo": "xoi-xeo",
    "ca-kho-to": "ca-kho-to",
    "ca-ri-ga": "ca-ri-ga",
    "bo-ne": "bo-ne",
    "mi-xao-gion": "mi-xao-gion",
    "rau-muong-xao": "rau-muong-xao",
    "ga-chien-nuoc-mam": "ga-ran-sot",
}

FOOD101_CLASS_MAP: dict[str, str] = {
    "chicken_wings": "ga-ran-sot",
    "sushi": "sushi-kimbap",
    "french_fries": "khoai-tay-chien",
    "spring_rolls": "cha-gio",
    "pizza": "pizza",
    "hamburger": "hamburger",
    "ramen": "mi-ramen",
    "spaghetti_bolognese": "mi-y-spaghetti",
    "steak": "bit-tet-steak",
    "bibimbap": "com-tron-bibimbap",
    "fried_rice": "com-chien",
}

# Keywords to exclude edible items from ImageNet-100 non-food negatives
FOOD_KEYWORDS = (
    "food", "soup", "stew", "bread", "cake", "pie", "pizza", "burger", "sandwich",
    "fruit", "apple", "banana", "orange", "lemon", "pineapple", "strawberry",
    "mushroom", "pepper", "cucumber", "broccoli", "cabbage", "corn", "meat",
    "plate", "bowl", "carbonara", "hotdog", "burrito", "ice cream", "pretzel",
    "espresso", "coffee", "tea", "wine", "beer", "guacamole", "spaghetti", "sushi",
    "egg", "fish", "crab", "lobster", "shrimp", "gyromitra",
)

# Extra Vietnamese classes held out exclusively for OOD evaluation (never seen in train)
VN_OOD_HOLDOUT_LABELS = {
    "banh-beo", "banh-bot-loc", "banh-chung", "banh-da-cua", "banh-giay",
    "banh-pia", "banh-tet", "banh-troi-nuoc", "banh-trung-thu", "chao-vit",
    "cua-hap-bia", "nem-chua", "oc-huong-xao", "sup-cua", "trung-vit-lon",
}

# Extra Food-101 classes held out exclusively for OOD evaluation
FOOD101_OOD_HOLDOUT_LABELS = {
    "donuts", "ice_cream", "pancakes", "waffles", "tiramisu", "cheesecake",
    "caesar_salad", "greek_salad", "pad_thai", "tacos", "dumplings", "gyoza",
    "sashimi", "takoyaki", "hot_dog", "nachos", "club_sandwich",
}


def center_crop_and_save(image_obj: Image.Image, dest_path: Path) -> bool:
    try:
        img = image_obj.convert("RGB")
        w, h = img.size
        if w < 32 or h < 32:
            return False
        crop_size = min(w, h)
        left = (w - crop_size) // 2
        top = (h - crop_size) // 2
        img = img.crop((left, top, left + crop_size, top + crop_size))
        img = img.resize((SAVE_SIZE, SAVE_SIZE), Image.Resampling.BILINEAR)
        dest_path.parent.mkdir(parents=True, exist_ok=True)
        img.save(dest_path, format="JPEG", quality=JPEG_QUALITY)
        return True
    except Exception:
        return False


def generate_synthetic_negatives(
    unknown_train_dir: Path,
    unknown_val_dir: Path,
    ood_dir: Path,
    count: int = 180,
    seed: int = 42,
) -> tuple[int, int, int]:
    rng = random.Random(seed)
    np_rng = np.random.default_rng(seed)
    t_cnt = v_cnt = o_cnt = 0

    for i in range(count):
        mode = i % 5
        if mode == 0:
            # Solid colors
            color = tuple(int(c) for c in np_rng.integers(0, 256, size=3))
            img = Image.new("RGB", (SAVE_SIZE, SAVE_SIZE), color=color)
        elif mode == 1:
            # Linear gradient
            c1 = np_rng.integers(0, 256, size=3).astype(np.float32)
            c2 = np_rng.integers(0, 256, size=3).astype(np.float32)
            alpha = np.linspace(0.0, 1.0, SAVE_SIZE, dtype=np.float32)
            if i % 2 == 0:
                arr = (c1[None, :] * (1 - alpha[:, None]) + c2[None, :] * alpha[:, None])
                arr = np.repeat(arr[:, None, :], SAVE_SIZE, axis=1)
            else:
                arr = (c1[None, :] * (1 - alpha[:, None]) + c2[None, :] * alpha[:, None])
                arr = np.repeat(arr[None, :, :], SAVE_SIZE, axis=0)
            img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
        elif mode == 2:
            # Checkerboard / stripes
            step = rng.choice([8, 16, 32, 64])
            c1 = np_rng.integers(0, 256, size=3).astype(np.uint8)
            c2 = np_rng.integers(0, 256, size=3).astype(np.uint8)
            yy, xx = np.indices((SAVE_SIZE, SAVE_SIZE))
            mask = (((xx // step) + (yy // step)) % 2 == 0)[..., None]
            arr = np.where(mask, c1, c2)
            img = Image.fromarray(arr, mode="RGB")
        elif mode == 3:
            # UI/screenshot-like card with rectangles and lines
            bg = (250, 250, 250) if rng.random() > 0.35 else (24, 24, 28)
            img = Image.new("RGB", (SAVE_SIZE, SAVE_SIZE), color=bg)
            draw = ImageDraw.Draw(img)
            for _ in range(rng.randint(4, 12)):
                x0 = rng.randint(0, SAVE_SIZE - 40)
                y0 = rng.randint(0, SAVE_SIZE - 20)
                x1 = rng.randint(x0 + 20, SAVE_SIZE)
                y1 = rng.randint(y0 + 8, min(SAVE_SIZE, y0 + 60))
                fill = tuple(int(c) for c in np_rng.integers(40, 240, size=3))
                draw.rectangle([x0, y0, x1, y1], fill=fill)
        else:
            # Random low/high-freq noise
            arr = np_rng.integers(0, 256, size=(SAVE_SIZE, SAVE_SIZE, 3), dtype=np.uint8)
            img = Image.fromarray(arr, mode="RGB")

        bucket = i % 10
        if bucket < 7:
            dest = unknown_train_dir / f"synth_{i:04d}.jpg"
            if center_crop_and_save(img, dest):
                t_cnt += 1
        elif bucket < 8:
            dest = unknown_val_dir / f"synth_{i:04d}.jpg"
            if center_crop_and_save(img, dest):
                v_cnt += 1
        else:
            dest = ood_dir / f"synth_{i:04d}.jpg"
            if center_crop_and_save(img, dest):
                o_cnt += 1

    return t_cnt, v_cnt, o_cnt


def process_vn_food(
    train_dir: Path,
    val_dir: Path,
    ood_dir: Path,
    max_train: int,
    max_val: int,
    max_unknown_train: int,
    max_unknown_val: int,
    max_ood: int,
    seed: int,
) -> tuple[dict[str, int], dict[str, int], int]:
    print("\n[1/3] Loading jeandeanny/vn-food-combined-2026 ...")
    ds = load_dataset("jeandeanny/vn-food-combined-2026")
    label_names = ds["train"].features["label"].names

    train_counts: dict[str, int] = defaultdict(int)
    val_counts: dict[str, int] = defaultdict(int)
    ood_count = 0
    rng = random.Random(seed)

    # Use dataset splits cleanly: train -> train, validation+test -> val (with overflow to train only if train < max_train)
    split_order = [("train", "train"), ("validation", "val"), ("test", "val")]
    skipped = 0

    for split_name, target_split in split_order:
        if split_name not in ds:
            continue
        split_ds = ds[split_name]
        indices = list(range(len(split_ds)))
        rng.shuffle(indices)

        for idx in indices:
            row = split_ds[idx]
            src_label = label_names[row["label"]]
            img = row["image"]

            if src_label in VN_CLASS_MAP:
                cid = VN_CLASS_MAP[src_label]
                if target_split == "train" and train_counts[cid] < max_train:
                    dest = train_dir / cid / f"vn_{split_name}_{idx:06d}.jpg"
                    if center_crop_and_save(img, dest):
                        train_counts[cid] += 1
                    else:
                        skipped += 1
                elif target_split == "val":
                    if val_counts[cid] < max_val:
                        dest = val_dir / cid / f"vn_{split_name}_{idx:06d}.jpg"
                        if center_crop_and_save(img, dest):
                            val_counts[cid] += 1
                        else:
                            skipped += 1
                    elif train_counts[cid] < max_train:
                        dest = train_dir / cid / f"vn_{split_name}_{idx:06d}.jpg"
                        if center_crop_and_save(img, dest):
                            train_counts[cid] += 1
                        else:
                            skipped += 1
            elif src_label in VN_OOD_HOLDOUT_LABELS:
                if target_split == "val" and ood_count < max_ood:
                    dest = ood_dir / f"vn_ood_{src_label}_{idx:06d}.jpg"
                    if center_crop_and_save(img, dest):
                        ood_count += 1
            else:
                # Other unused Vietnamese dishes -> other_unknown
                if target_split == "train" and train_counts["other_unknown"] < max_unknown_train:
                    dest = train_dir / "other_unknown" / f"vn_unk_{idx:06d}.jpg"
                    if center_crop_and_save(img, dest):
                        train_counts["other_unknown"] += 1
                elif target_split == "val" and val_counts["other_unknown"] < max_unknown_val:
                    dest = val_dir / "other_unknown" / f"vn_unk_{idx:06d}.jpg"
                    if center_crop_and_save(img, dest):
                        val_counts["other_unknown"] += 1

    print(f"VN Food done. skipped={skipped}, ood_holdout={ood_count}")
    return dict(train_counts), dict(val_counts), ood_count


def process_food101_streaming(
    train_dir: Path,
    val_dir: Path,
    ood_dir: Path,
    train_counts: dict[str, int],
    val_counts: dict[str, int],
    max_train: int,
    max_val: int,
    max_unknown_train: int,
    max_unknown_val: int,
    max_ood: int,
    seed: int,
) -> int:
    print("\n[2/3] Streaming ethz/food101 ...")
    # Stream validation first (smaller and clean) then train
    f101_target_classes = set(FOOD101_CLASS_MAP.values())
    f101_ood_count = 0
    f101_unk_train = 0
    f101_unk_val = 0

    # Per-source caps so combined classes like com-chien / ga-ran-sot stay balanced
    src_train_cap = {
        "chicken_wings": 320,
        "fried_rice": 180,
    }
    src_val_cap = {
        "chicken_wings": 60,
        "fried_rice": 30,
    }
    src_train_cnt: dict[str, int] = defaultdict(int)
    src_val_cnt: dict[str, int] = defaultdict(int)

    # Fetch label names from non-streaming info metadata
    info_ds = load_dataset("ethz/food101", split="train", streaming=True)
    label_names = info_ds.features["label"].names

    for split_name, is_val in [("validation", True), ("train", False)]:
        stream = load_dataset("ethz/food101", split=split_name, streaming=True)
        stream = stream.shuffle(seed=seed, buffer_size=2000)

        for idx, row in enumerate(stream):
            src_label = label_names[row["label"]]
            img = row["image"]

            if src_label in FOOD101_CLASS_MAP:
                cid = FOOD101_CLASS_MAP[src_label]
                if is_val:
                    cap = src_val_cap.get(src_label, max_val)
                    if src_val_cnt[src_label] < cap and val_counts.get(cid, 0) < max_val + 40:
                        dest = val_dir / cid / f"f101_{src_label}_{idx:06d}.jpg"
                        if center_crop_and_save(img, dest):
                            src_val_cnt[src_label] += 1
                            val_counts[cid] = val_counts.get(cid, 0) + 1
                else:
                    cap = src_train_cap.get(src_label, max_train)
                    if src_train_cnt[src_label] < cap and train_counts.get(cid, 0) < max_train + 80:
                        dest = train_dir / cid / f"f101_{src_label}_{idx:06d}.jpg"
                        if center_crop_and_save(img, dest):
                            src_train_cnt[src_label] += 1
                            train_counts[cid] = train_counts.get(cid, 0) + 1
            elif src_label in FOOD101_OOD_HOLDOUT_LABELS:
                if is_val and f101_ood_count < max_ood:
                    dest = ood_dir / f"f101_ood_{src_label}_{idx:06d}.jpg"
                    if center_crop_and_save(img, dest):
                        f101_ood_count += 1
            else:
                if not is_val and f101_unk_train < max_unknown_train:
                    dest = train_dir / "other_unknown" / f"f101_unk_{src_label}_{idx:06d}.jpg"
                    if center_crop_and_save(img, dest):
                        f101_unk_train += 1
                        train_counts["other_unknown"] = train_counts.get("other_unknown", 0) + 1
                elif is_val and f101_unk_val < max_unknown_val:
                    dest = val_dir / "other_unknown" / f"f101_unk_{src_label}_{idx:06d}.jpg"
                    if center_crop_and_save(img, dest):
                        f101_unk_val += 1
                        val_counts["other_unknown"] = val_counts.get("other_unknown", 0) + 1

            # Early stop check when all caps are satisfied
            if is_val:
                targets_done = all(
                    src_val_cnt[s] >= src_val_cap.get(s, max_val)
                    for s in FOOD101_CLASS_MAP
                )
                if targets_done and f101_unk_val >= max_unknown_val and f101_ood_count >= max_ood:
                    break
            else:
                targets_done = all(
                    src_train_cnt[s] >= src_train_cap.get(s, max_train)
                    for s in FOOD101_CLASS_MAP
                )
                if targets_done and f101_unk_train >= max_unknown_train:
                    break

        print(f"  food101 {split_name} done: targets={len(f101_target_classes)}, ood={f101_ood_count}, unk_t={f101_unk_train}, unk_v={f101_unk_val}")

    return f101_ood_count


def process_imagenet100_nonfood(
    train_dir: Path,
    val_dir: Path,
    ood_dir: Path,
    train_counts: dict[str, int],
    val_counts: dict[str, int],
    max_train: int,
    max_val: int,
    max_ood: int,
    seed: int,
) -> int:
    print("\n[3/3] Streaming clane9/imagenet-100 non-food negatives ...")
    stream = load_dataset("clane9/imagenet-100", split="train", streaming=True)
    label_names = stream.features["label"].names
    stream = stream.shuffle(seed=seed, buffer_size=1000)

    t_cnt = v_cnt = o_cnt = 0
    for idx, row in enumerate(stream):
        name = label_names[row["label"]].lower()
        if any(kw in name for kw in FOOD_KEYWORDS):
            continue
        img = row["image"]
        if t_cnt < max_train:
            dest = train_dir / "other_unknown" / f"in100_{idx:06d}.jpg"
            if center_crop_and_save(img, dest):
                t_cnt += 1
                train_counts["other_unknown"] = train_counts.get("other_unknown", 0) + 1
        elif v_cnt < max_val:
            dest = val_dir / "other_unknown" / f"in100_{idx:06d}.jpg"
            if center_crop_and_save(img, dest):
                v_cnt += 1
                val_counts["other_unknown"] = val_counts.get("other_unknown", 0) + 1
        elif o_cnt < max_ood:
            dest = ood_dir / f"in100_ood_{idx:06d}.jpg"
            if center_crop_and_save(img, dest):
                o_cnt += 1
        else:
            break

    print(f"ImageNet-100 non-food done: train={t_cnt}, val={v_cnt}, ood_holdout={o_cnt}")
    return o_cnt


def main() -> None:
    parser = argparse.ArgumentParser(description="Build NutriVision v2.0.0 41-class dataset")
    parser.add_argument("--labels-json", type=Path, required=True)
    parser.add_argument("--out-dir", type=Path, default=Path("/content/v2_data"))
    parser.add_argument("--max-train", type=int, default=420)
    parser.add_argument("--max-val", type=int, default=70)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    manifest = json.loads(args.labels_json.read_text(encoding="utf-8"))
    class_ids = [c["id"] for c in sorted(manifest["classes"], key=lambda x: x["index"])]

    train_dir = args.out_dir / "train"
    val_dir = args.out_dir / "val"
    ood_dir = args.out_dir / "ood_holdout"
    for cid in class_ids:
        (train_dir / cid).mkdir(parents=True, exist_ok=True)
        (val_dir / cid).mkdir(parents=True, exist_ok=True)
    ood_dir.mkdir(parents=True, exist_ok=True)

    train_counts, val_counts, vn_ood = process_vn_food(
        train_dir, val_dir, ood_dir,
        max_train=args.max_train,
        max_val=args.max_val,
        max_unknown_train=600,
        max_unknown_val=100,
        max_ood=350,
        seed=args.seed,
    )

    f101_ood = process_food101_streaming(
        train_dir, val_dir, ood_dir,
        train_counts, val_counts,
        max_train=args.max_train,
        max_val=args.max_val,
        max_unknown_train=500,
        max_unknown_val=100,
        max_ood=350,
        seed=args.seed,
    )

    in100_ood = process_imagenet100_nonfood(
        train_dir, val_dir, ood_dir,
        train_counts, val_counts,
        max_train=500,
        max_val=100,
        max_ood=250,
        seed=args.seed,
    )

    st, sv, so = generate_synthetic_negatives(
        train_dir / "other_unknown",
        val_dir / "other_unknown",
        ood_dir,
        count=180,
        seed=args.seed,
    )
    train_counts["other_unknown"] = train_counts.get("other_unknown", 0) + st
    val_counts["other_unknown"] = val_counts.get("other_unknown", 0) + sv

    print("\n=== DATASET SUMMARY ===")
    total_t = total_v = 0
    low_classes = []
    for cid in class_ids:
        tc = len(list((train_dir / cid).glob("*.jpg")))
        vc = len(list((val_dir / cid).glob("*.jpg")))
        total_t += tc
        total_v += vc
        print(f"  {cid:22s}: train={tc:4d}, val={vc:3d}")
        if tc + vc < 30:
            low_classes.append((cid, tc, vc))

    total_ood = len(list(ood_dir.glob("*.jpg")))
    print(f"TOTAL: train={total_t}, val={total_v}, ood_holdout={total_ood} (vn={vn_ood}, f101={f101_ood}, in100={in100_ood}, synth={so})")

    if low_classes:
        raise RuntimeError(f"Classes with fewer than 30 images: {low_classes}")


if __name__ == "__main__":
    main()

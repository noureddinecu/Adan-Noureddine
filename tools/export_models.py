"""Prepare the on-device models for the Android app.

Creates, in android/app/src/main/assets/:

  vehicles.onnx      YOLO vehicle detector (COCO: car, motorcycle, bus, truck)
  plates.onnx        YOLO licence-plate detector (optional)
  clip_image.onnx    CLIP image encoder (make / model / body type / colour)
  clip_labels.json   labels from tools/labels.yaml + their CLIP text embeddings

Usage (Python 3.10-3.12):
    pip install -r tools/requirements.txt
    python tools/export_models.py

Plate model: pass --plate-weights with a YOLO .pt trained on plates (path or URL).
Without it, a few public plate models on Hugging Face are tried; if none can be
downloaded the app still works, by searching the lower part of each vehicle.
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
import tempfile
import urllib.request
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUT = ROOT / "android" / "app" / "src" / "main" / "assets"

# Public YOLO plate detectors (repo, preferred file). Tried in order.
PLATE_CANDIDATES = [
    ("morsetechlab/yolov11-license-plate-detection", "license-plate-finetune-v1n.pt"),
    ("keremberke/yolov8n-license-plate-extraction", "best.pt"),
]

# CLIP variants, smallest first. MobileCLIP2-S0 is ~45 MB and fast on phones.
CLIP_CANDIDATES = [
    ("MobileCLIP2-S0", "dfndr2b"),
    ("MobileCLIP-S1", "datacompdr"),
    ("ViT-B-32", "laion2b_s34b_b79k"),
]


def log(msg: str) -> None:
    print(f"[export] {msg}", flush=True)


# --------------------------------------------------------------------------- YOLO

def export_yolo(weights: str, dst: Path, imgsz: int) -> None:
    from ultralytics import YOLO

    model = YOLO(weights)
    onnx_path = Path(model.export(format="onnx", imgsz=imgsz, simplify=True, opset=17, dynamic=False))
    shutil.copy(onnx_path, dst)
    check_yolo(dst, imgsz, model.names)
    log(f"{dst.name}: {dst.stat().st_size / 1e6:.1f} MB")


def check_yolo(path: Path, imgsz: int, names: dict) -> None:
    """Runs the exported model the same way the app does and prints what it sees."""
    import onnxruntime as ort
    from PIL import Image
    from ultralytics.utils import ASSETS

    sess = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])
    inp = sess.get_inputs()[0]
    log(f"{path.name}: input {inp.shape}, output {sess.get_outputs()[0].shape}")
    img = Image.open(ASSETS / "bus.jpg").convert("RGB")
    s = min(imgsz / img.width, imgsz / img.height)
    canvas = Image.new("RGB", (imgsz, imgsz), (114, 114, 114))
    canvas.paste(img.resize((round(img.width * s), round(img.height * s))),
                 ((imgsz - round(img.width * s)) // 2, (imgsz - round(img.height * s)) // 2))
    x = np.asarray(canvas, dtype=np.float32).transpose(2, 0, 1)[None] / 255.0
    out = sess.run(None, {inp.name: x})[0]
    if out.shape[-1] == 6 and out.shape[1] != 6:  # end-to-end [1, N, 6]
        found = [(names[int(c)], float(p)) for *_, p, c in out[0] if p > 0.35]
    else:  # [1, 4 + classes, anchors]
        scores = out[0, 4:]
        cls = scores.argmax(0)
        conf = scores.max(0)
        found = [(names[int(c)], float(p)) for c, p in zip(cls, conf) if p > 0.35]
    summary = {}
    for n, _ in found:
        summary[n] = summary.get(n, 0) + 1
    log(f"{path.name}: sanity check on bus.jpg (before NMS): {summary or 'nothing'}")


def find_plate_weights(arg: str | None) -> str | None:
    if arg:
        if arg.startswith("http"):
            dst = Path(tempfile.gettempdir()) / "plate_weights.pt"
            urllib.request.urlretrieve(arg, dst)
            return str(dst)
        return arg
    try:
        from huggingface_hub import hf_hub_download, list_repo_files
    except ImportError:
        return None
    for repo, preferred in PLATE_CANDIDATES:
        try:
            files = [f for f in list_repo_files(repo) if f.endswith(".pt")]
            if not files:
                continue
            name = preferred if preferred in files else sorted(files, key=len)[0]
            path = hf_hub_download(repo, name)
            log(f"plate model: {repo}/{name}")
            return path
        except Exception as e:  # noqa: BLE001 - any failure just means "try the next one"
            log(f"plate model {repo} unavailable: {e.__class__.__name__}: {e}")
    return None


# --------------------------------------------------------------------------- CLIP

def _export_clip_image(name: str, tag: str, onnx_path: Path):
    """Exports the image encoder and checks ONNX Runtime gives the same embeddings."""
    import onnxruntime as ort
    import open_clip
    import torch

    log(f"CLIP: loading {name} ({tag})")
    model, _, _ = open_clip.create_model_and_transforms(name, pretrained=tag)
    model.eval()
    try:  # MobileCLIP: fuse train-time branches for faster inference
        from timm.utils import reparameterize_model

        model = reparameterize_model(model)
        model.eval()
    except Exception as e:  # noqa: BLE001
        log(f"reparameterize skipped: {e}")

    cfg = open_clip.get_model_preprocess_cfg(model)
    size = cfg.get("size", 224)
    size = int(size[0] if isinstance(size, (tuple, list)) else size)
    mean = [float(v) for v in cfg.get("mean", open_clip.OPENAI_DATASET_MEAN)]
    std = [float(v) for v in cfg.get("std", open_clip.OPENAI_DATASET_STD)]
    resize_mode = cfg.get("resize_mode", "shortest")
    log(f"CLIP preprocess: size={size} mean={mean} std={std} resize={resize_mode}")

    class ImageEncoder(torch.nn.Module):
        def __init__(self, m):
            super().__init__()
            self.m = m

        def forward(self, x):
            return self.m.encode_image(x)

    # Realistic input: pixels in 0..1, normalised like the app does.
    torch.manual_seed(0)
    pixels = torch.rand(2, 3, size, size)
    m_ = torch.tensor(mean).view(1, 3, 1, 1)
    s_ = torch.tensor(std).view(1, 3, 1, 1)
    test = (pixels - m_) / s_
    with torch.no_grad():
        ref = model.encode_image(test).numpy()

    kwargs = dict(input_names=["image"], output_names=["embedding"], opset_version=17)
    for exporter in ("legacy", "dynamo"):
        try:
            with torch.no_grad():
                torch.onnx.export(ImageEncoder(model).eval(), test[:1], str(onnx_path),
                                  dynamo=(exporter == "dynamo"), **kwargs)
            sess = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
            got = np.concatenate([sess.run(None, {sess.get_inputs()[0].name: test[i:i + 1].numpy()})[0]
                                  for i in range(len(test))])
            cos = min(float((r * g).sum() / (np.linalg.norm(r) * np.linalg.norm(g))) for r, g in zip(ref, got))
            log(f"clip_image.onnx ({name}, {exporter} exporter): {onnx_path.stat().st_size / 1e6:.1f} MB, cos={cos:.5f}")
            if cos >= 0.99:
                # the dynamo exporter may save weights next to the model: fold them in
                data = onnx_path.with_name(onnx_path.name + ".data")
                if data.exists():
                    import onnx

                    onnx.save(onnx.load(str(onnx_path)), str(onnx_path), save_as_external_data=False)
                    data.unlink()
                return model, size, mean, std, resize_mode
        except Exception as e:  # noqa: BLE001
            log(f"{exporter} exporter failed: {e.__class__.__name__}: {e}")
    raise RuntimeError("ONNX output differs from PyTorch")


def export_clip(out: Path, labels_file: Path, only: str | None) -> None:
    import open_clip
    import torch
    import yaml

    labels = yaml.safe_load(labels_file.read_text(encoding="utf-8"))
    name = None
    candidates = [c for c in CLIP_CANDIDATES if only is None or c[0] == only]
    exported = None
    for name, tag in candidates:
        try:
            exported = _export_clip_image(name, tag, out / "clip_image.onnx")
            break
        except Exception as e:  # noqa: BLE001 - try the next (larger) model
            log(f"CLIP {name}: {e.__class__.__name__}: {e}")
    if exported is None:
        raise RuntimeError("no CLIP model could be exported correctly")
    model, size, mean, std, resize_mode = exported

    tokenizer = open_clip.get_tokenizer(name)
    groups = {
        "make_model": (labels.get("makes_models", []), "a photo of a {}, a type of car."),
        "body_type": (labels.get("body_types", []), "a photo of a {} car."),
        "color": (labels.get("colors", []), "a photo of a {} car."),
    }
    out_groups = {}
    with torch.no_grad():
        for key, (items, template) in groups.items():
            if not items:
                continue
            t = model.encode_text(tokenizer([template.format(i) for i in items]))
            t = t / t.norm(dim=-1, keepdim=True)
            out_groups[key] = {"labels": items, "embeddings": np.round(t.numpy(), 5).tolist()}
    data = {
        "model": f"{name}/{tag}",
        "image_size": size,
        "mean": mean,
        "std": std,
        "resize_mode": resize_mode,
        "logit_scale": float(model.logit_scale.exp().item()),
        "min_confidence": float(labels.get("min_confidence", 0.2)),
        "groups": out_groups,
    }
    (out / "clip_labels.json").write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    log(f"clip_labels.json: {sum(len(g['labels']) for g in out_groups.values())} labels")


# --------------------------------------------------------------------------- main

def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--vehicle-weights", default="yolo11n.pt", help="YOLO weights for vehicles (COCO)")
    ap.add_argument("--imgsz", type=int, default=640)
    ap.add_argument("--plate-weights", default=None, help="YOLO plate weights (.pt path or URL)")
    ap.add_argument("--labels", type=Path, default=ROOT / "tools" / "labels.yaml")
    ap.add_argument("--clip", default=None, help=f"force one CLIP model: {[c[0] for c in CLIP_CANDIDATES]}")
    ap.add_argument("--skip-clip", action="store_true")
    ap.add_argument("--skip-plates", action="store_true")
    args = ap.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)

    export_yolo(args.vehicle_weights, args.out / "vehicles.onnx", args.imgsz)

    if not args.skip_plates:
        weights = find_plate_weights(args.plate_weights)
        if weights:
            try:
                export_yolo(weights, args.out / "plates.onnx", args.imgsz)
            except Exception as e:  # noqa: BLE001
                log(f"plate model export failed, app will search the lower part of vehicles: {e}")
        else:
            log("no plate model: the app will search the lower part of each vehicle")

    if not args.skip_clip:
        export_clip(args.out, args.labels, args.clip)

    log("done:")
    for f in sorted(args.out.glob("*")):
        if f.suffix in {".onnx", ".json"}:
            log(f"  {f.name:20s} {f.stat().st_size / 1e6:6.1f} MB")
    return 0


if __name__ == "__main__":
    sys.exit(main())

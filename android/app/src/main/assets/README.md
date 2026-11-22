Model files go here (created by tools/export_models.py, or automatically by the
GitHub Actions build):

- vehicles.onnx       YOLO vehicle detector (required)
- plates.onnx         YOLO plate detector (optional, recommended)
- clip_image.onnx     CLIP image encoder (optional: make/model/body/colour)
- clip_labels.json    labels + text embeddings for clip_image.onnx

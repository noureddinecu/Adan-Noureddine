package ma.adan.anpr.core

/**
 * Decodes the output of a YOLO model exported to TFLite by Ultralytics.
 *
 * Two layouts are supported:
 *  - classic (YOLOv8 / YOLO11): [1, 4 + classes, anchors], boxes as cx, cy, w, h
 *  - end-to-end (YOLO26, NMS-free): [1, N, 6], rows of x0, y0, x1, y1, score, class
 *
 * Coordinates may be normalised (0..1) or in input pixels; both are handled.
 */
object YoloDecode {
    fun decode(
        output: FloatArray,
        shape: IntArray,
        inputSize: Int,
        minScore: Float,
        allowedClasses: Set<Int>? = null,
        iouThreshold: Float = 0.5f,
    ): List<Detection> {
        require(shape.size == 3) { "unexpected YOLO output shape ${shape.contentToString()}" }
        val dets = if (shape[2] == 6 && shape[1] != 6) {
            decodeEndToEnd(output, shape[1], inputSize, minScore, allowedClasses)
        } else {
            nms(decodeClassic(output, shape[1], shape[2], inputSize, minScore, allowedClasses), iouThreshold)
        }
        return dets
    }

    private fun decodeClassic(
        out: FloatArray, channels: Int, anchors: Int, inputSize: Int, minScore: Float, allowed: Set<Int>?,
    ): List<Detection> {
        val classes = channels - 4
        // Find if coordinates are normalised by looking at the largest width.
        var maxCoord = 0f
        for (a in 0 until anchors) maxCoord = maxOf(maxCoord, out[2 * anchors + a])
        val k = if (maxCoord <= 2f) inputSize.toFloat() else 1f
        val res = ArrayList<Detection>()
        for (a in 0 until anchors) {
            var best = -1
            var bestScore = minScore
            for (c in 0 until classes) {
                if (allowed != null && c !in allowed) continue
                val s = out[(4 + c) * anchors + a]
                if (s > bestScore) {
                    bestScore = s; best = c
                }
            }
            if (best < 0) continue
            val cx = out[a] * k
            val cy = out[anchors + a] * k
            val w = out[2 * anchors + a] * k
            val h = out[3 * anchors + a] * k
            res += Detection(Box(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2), best, bestScore)
        }
        return res
    }

    private fun decodeEndToEnd(
        out: FloatArray, rows: Int, inputSize: Int, minScore: Float, allowed: Set<Int>?,
    ): List<Detection> {
        var maxCoord = 0f
        for (r in 0 until rows) maxCoord = maxOf(maxCoord, out[r * 6 + 2], out[r * 6 + 3])
        val k = if (maxCoord <= 2f) inputSize.toFloat() else 1f
        val res = ArrayList<Detection>()
        for (r in 0 until rows) {
            val o = r * 6
            val score = out[o + 4]
            val cls = out[o + 5].toInt()
            if (score < minScore || (allowed != null && cls !in allowed)) continue
            res += Detection(Box(out[o] * k, out[o + 1] * k, out[o + 2] * k, out[o + 3] * k), cls, score)
        }
        return res
    }

    /** Class-agnostic NMS (a car must not also be reported as a truck). */
    fun nms(dets: List<Detection>, iouThreshold: Float): List<Detection> {
        val sorted = dets.sortedByDescending { it.score }
        val keep = ArrayList<Detection>()
        for (d in sorted) {
            if (keep.none { it.box.iou(d.box) > iouThreshold }) keep += d
            if (keep.size >= 100) break
        }
        return keep
    }
}

/** Letterbox parameters used to fit a frame into the square model input. */
data class Letterbox(val scale: Float, val padX: Float, val padY: Float) {
    fun toImage(b: Box) = Box((b.x0 - padX) / scale, (b.y0 - padY) / scale, (b.x1 - padX) / scale, (b.y1 - padY) / scale)

    companion object {
        fun of(w: Int, h: Int, size: Int): Letterbox {
            val s = minOf(size.toFloat() / w, size.toFloat() / h)
            return Letterbox(s, (size - w * s) / 2f, (size - h * s) / 2f)
        }
    }
}

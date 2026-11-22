package ma.adan.anpr.core

import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/** Axis-aligned box in image pixels. */
data class Box(val x0: Float, val y0: Float, val x1: Float, val y1: Float) {
    val width get() = x1 - x0
    val height get() = y1 - y0
    val area get() = max(0f, width) * max(0f, height)
    val cx get() = (x0 + x1) / 2f
    val cy get() = (y0 + y1) / 2f
    val diagonal get() = sqrt(width * width + height * height)

    fun iou(o: Box): Float {
        val iw = min(x1, o.x1) - max(x0, o.x0)
        val ih = min(y1, o.y1) - max(y0, o.y0)
        if (iw <= 0f || ih <= 0f) return 0f
        val inter = iw * ih
        return inter / (area + o.area - inter)
    }

    fun contains(x: Float, y: Float, margin: Float = 0f): Boolean {
        val mx = width * margin
        val my = height * margin
        return x >= x0 - mx && x <= x1 + mx && y >= y0 - my && y <= y1 + my
    }

    fun shift(dx: Float, dy: Float) = Box(x0 + dx, y0 + dy, x1 + dx, y1 + dy)

    fun clip(w: Int, h: Int) = Box(
        x0.coerceIn(0f, w.toFloat()), y0.coerceIn(0f, h.toFloat()),
        x1.coerceIn(0f, w.toFloat()), y1.coerceIn(0f, h.toFloat()),
    )

    /** Grow by a fraction of the size on each side. */
    fun expand(fx: Float, fy: Float = fx) =
        Box(x0 - width * fx, y0 - height * fy, x1 + width * fx, y1 + height * fy)

    fun scale(s: Float) = Box(x0 * s, y0 * s, x1 * s, y1 * s)
}

/** Maps image coordinates to a view showing the image "fit center" (or "fill center", cropped). */
data class FitTransform(val scale: Float, val dx: Float, val dy: Float) {
    fun toView(b: Box) = Box(b.x0 * scale + dx, b.y0 * scale + dy, b.x1 * scale + dx, b.y1 * scale + dy)
    fun toImageX(x: Float) = (x - dx) / scale
    fun toImageY(y: Float) = (y - dy) / scale

    companion object {
        fun of(imageW: Int, imageH: Int, viewW: Float, viewH: Float, fill: Boolean = false): FitTransform {
            if (imageW <= 0 || imageH <= 0) return FitTransform(1f, 0f, 0f)
            val s = if (fill) max(viewW / imageW, viewH / imageH) else min(viewW / imageW, viewH / imageH)
            return FitTransform(s, (viewW - imageW * s) / 2f, (viewH - imageH * s) / 2f)
        }
    }
}

package ma.adan.anpr.core

import kotlin.math.max
import kotlin.math.min

/** Pure image helpers on grayscale arrays (0..255), so they can be unit tested. */
object ImageMath {
    fun luma(argb: Int): Int {
        val r = (argb shr 16) and 0xFF
        val g = (argb shr 8) and 0xFF
        val b = argb and 0xFF
        return (r * 299 + g * 587 + b * 114) / 1000
    }

    /** Variance of the Laplacian: high for sharp images, low for blurred ones. */
    fun sharpness(gray: IntArray, w: Int, h: Int): Float {
        if (w < 3 || h < 3) return 0f
        var sum = 0.0
        var sumSq = 0.0
        var n = 0
        for (y in 1 until h - 1) {
            val row = y * w
            for (x in 1 until w - 1) {
                val i = row + x
                val lap = gray[i - w] + gray[i + w] + gray[i - 1] + gray[i + 1] - 4 * gray[i]
                sum += lap
                sumSq += lap.toDouble() * lap
                n++
            }
        }
        val mean = sum / n
        return (sumSq / n - mean * mean).toFloat()
    }

    /** Otsu threshold of a grayscale image. */
    fun otsu(gray: IntArray): Int {
        val hist = IntArray(256)
        for (v in gray) hist[v.coerceIn(0, 255)]++
        val total = gray.size
        var sumAll = 0.0
        for (i in 0..255) sumAll += i.toDouble() * hist[i]
        var sumB = 0.0
        var wB = 0
        var best = 0.0
        var threshold = 127
        for (t in 0..255) {
            wB += hist[t]
            if (wB == 0) continue
            val wF = total - wB
            if (wF == 0) break
            sumB += t.toDouble() * hist[t]
            val mB = sumB / wB
            val mF = (sumAll - sumB) / wF
            val between = wB.toDouble() * wF * (mB - mF) * (mB - mF)
            if (between > best) {
                best = between
                threshold = t
            }
        }
        return threshold
    }

    /** Ink mask: true where the pixel is dark text on a light plate. */
    fun inkMask(gray: IntArray): BooleanArray {
        val t = otsu(gray)
        return BooleanArray(gray.size) { gray[it] <= t }
    }

    /**
     * Isolates the letter between the two digit groups of a Moroccan plate.
     * The gap also contains the two vertical bars; those are tall and thin and
     * are removed. Returns the column range [start, end) of the letter, or null.
     */
    fun letterColumns(mask: BooleanArray, w: Int, h: Int): IntRange? {
        val ink = IntArray(w) { x -> (0 until h).count { y -> mask[y * w + x] } }
        val blobs = ArrayList<IntRange>()
        var start = -1
        for (x in 0..w) {
            val on = x < w && ink[x] > max(1, h / 20)
            if (on && start < 0) start = x
            if (!on && start >= 0) {
                blobs += start until x
                start = -1
            }
        }
        val candidates = blobs.filter { r ->
            val bw = r.last - r.first + 1
            val fill = r.sumOf { ink[it] }.toFloat() / (bw * h)
            val tallThinBar = bw < h * 0.12f && fill > 0.6f
            !tallThinBar && bw >= 2
        }
        return candidates.maxByOrNull { r -> r.sumOf { ink[it] } }
    }

    /**
     * Crops the ink of [mask] (inside the given columns) and resizes it to a
     * [size]x[size] float grid, keeping the aspect ratio, for template matching.
     */
    fun normalizedGlyph(mask: BooleanArray, w: Int, h: Int, cols: IntRange = 0 until w, size: Int = 24): FloatArray? {
        var x0 = Int.MAX_VALUE
        var y0 = Int.MAX_VALUE
        var x1 = -1
        var y1 = -1
        for (y in 0 until h) for (x in cols) {
            if (mask[y * w + x]) {
                x0 = min(x0, x); x1 = max(x1, x); y0 = min(y0, y); y1 = max(y1, y)
            }
        }
        if (x1 < 0) return null
        val gw = x1 - x0 + 1
        val gh = y1 - y0 + 1
        val s = (size - 2).toFloat() / max(gw, gh)
        val out = FloatArray(size * size)
        val ox = (size - gw * s) / 2f
        val oy = (size - gh * s) / 2f
        for (gy in 0 until size) for (gx in 0 until size) {
            val sx = ((gx - ox) / s).toInt() + x0
            val sy = ((gy - oy) / s).toInt() + y0
            if (sx in x0..x1 && sy in y0..y1 && mask[sy * w + sx]) out[gy * size + gx] = 1f
        }
        return out
    }

    /** Pearson correlation of two equally sized grids, in -1..1. */
    fun correlation(a: FloatArray, b: FloatArray): Float {
        val n = a.size
        val ma = a.average()
        val mb = b.average()
        var num = 0.0
        var da = 0.0
        var db = 0.0
        for (i in 0 until n) {
            val x = a[i] - ma
            val y = b[i] - mb
            num += x * y; da += x * x; db += y * y
        }
        if (da == 0.0 || db == 0.0) return 0f
        return (num / kotlin.math.sqrt(da * db)).toFloat()
    }
}

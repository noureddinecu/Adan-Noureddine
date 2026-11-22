package ma.adan.anpr.core

/** One object found by the detector in one frame. */
data class Detection(val box: Box, val cls: Int, val score: Float)

class Track(val id: Int, var box: Box, cls: Int, score: Float, timeMs: Long) {
    var vx = 0f
        private set
    var vy = 0f
        private set
    var hits = 1
        internal set
    var missed = 0
        internal set
    var lastSeenMs = timeMs
        internal set
    val firstSeenMs = timeMs
    private val classScores = HashMap<Int, Float>().apply { put(cls, score) }

    /** Most voted class over the life of the track (car / truck often flicker). */
    val cls: Int get() = classScores.maxBy { it.value }.key

    /** Where the box should be in the next frame, assuming constant speed. */
    fun predicted(): Box = box.shift(vx * (missed + 1), vy * (missed + 1))

    internal fun update(det: Detection, timeMs: Long) {
        val steps = (missed + 1).toFloat()
        val nvx = (det.box.cx - box.cx) / steps
        val nvy = (det.box.cy - box.cy) / steps
        vx = if (hits == 1) nvx else 0.6f * nvx + 0.4f * vx
        vy = if (hits == 1) nvy else 0.6f * nvy + 0.4f * vy
        box = det.box
        hits++
        missed = 0
        lastSeenMs = timeMs
        classScores[det.cls] = (classScores[det.cls] ?: 0f) + det.score
    }
}

/**
 * Small multi-object tracker built for fast vehicles.
 *
 * Boxes of a fast car barely overlap between two frames, so matching uses the
 * position predicted from the car's speed, and falls back to the distance
 * between centres when the overlap is too small.
 */
class Tracker(
    private val maxMissed: Int = 12,
    private val minIou: Float = 0.05f,
    private val maxCenterDistance: Float = 1.2f, // in vehicle diagonals
    private val newTrackScore: Float = 0.3f,
) {
    private val tracks = ArrayList<Track>()
    private var nextId = 1

    val active: List<Track> get() = tracks

    /** Returns the tracks seen in this frame. */
    fun update(detections: List<Detection>, timeMs: Long): List<Track> {
        data class Pair(val t: Track, val d: Int, val cost: Float)

        val pairs = ArrayList<Pair>()
        for (t in tracks) {
            val p = t.predicted()
            for ((j, d) in detections.withIndex()) {
                val iou = p.iou(d.box)
                val cost = if (iou >= minIou) {
                    1f - iou
                } else {
                    val dx = p.cx - d.box.cx
                    val dy = p.cy - d.box.cy
                    val dist = kotlin.math.sqrt(dx * dx + dy * dy) / maxOf(p.diagonal, d.box.diagonal, 1f)
                    if (dist > maxCenterDistance) continue
                    // also require a similar size, else two different cars could swap
                    val ratio = d.box.area / maxOf(p.area, 1f)
                    if (ratio < 0.4f || ratio > 2.5f) continue
                    1f + dist
                }
                pairs += Pair(t, j, cost + if (t.cls != d.cls) 0.2f else 0f)
            }
        }
        pairs.sortBy { it.cost }

        val usedTracks = HashSet<Int>()
        val usedDets = HashSet<Int>()
        val seen = ArrayList<Track>()
        for (p in pairs) {
            if (p.t.id in usedTracks || p.d in usedDets) continue
            usedTracks += p.t.id
            usedDets += p.d
            p.t.update(detections[p.d], timeMs)
            seen += p.t
        }
        for (t in tracks) if (t.id !in usedTracks) t.missed++
        tracks.removeAll { it.missed > maxMissed }

        for ((j, d) in detections.withIndex()) {
            if (j in usedDets || d.score < newTrackScore) continue
            val t = Track(nextId++, d.box, d.cls, d.score, timeMs)
            tracks += t
            seen += t
        }
        return seen
    }

    fun reset() {
        tracks.clear()
    }
}

/** Keeps the [k] best items by score. */
class TopK<T>(private val k: Int) {
    private val items = ArrayList<kotlin.Pair<Float, T>>()

    val values: List<T> get() = items.sortedByDescending { it.first }.map { it.second }
    val best: T? get() = items.maxByOrNull { it.first }?.second
    val bestScore: Float get() = items.maxOfOrNull { it.first } ?: Float.NEGATIVE_INFINITY
    val size get() = items.size

    /** Returns the item that was pushed out (to recycle it), or [item] itself if rejected. */
    fun offer(score: Float, item: T): OfferResult<T> {
        if (items.size < k) {
            items += score to item
            return OfferResult(true, null)
        }
        val worst = items.indices.minBy { items[it].first }
        if (score <= items[worst].first) return OfferResult(false, item)
        val removed = items[worst].second
        items[worst] = score to item
        return OfferResult(true, removed)
    }

    data class OfferResult<T>(val accepted: Boolean, val dropped: T?)
}

/** Picks the vehicle under the user's finger. */
object HitTest {
    fun <T> pick(items: List<T>, box: (T) -> Box, x: Float, y: Float, maxDistance: Float = 60f): T? {
        val inside = items.filter { box(it).contains(x, y, margin = 0.08f) }
        // Several boxes overlap (car behind car): the smallest is the one tapped.
        if (inside.isNotEmpty()) return inside.minBy { box(it).area }
        return items.minByOrNull {
            val b = box(it)
            val dx = (x - x.coerceIn(b.x0, b.x1))
            val dy = (y - y.coerceIn(b.y0, b.y1))
            dx * dx + dy * dy
        }?.takeIf {
            val b = box(it)
            val dx = (x - x.coerceIn(b.x0, b.x1))
            val dy = (y - y.coerceIn(b.y0, b.y1))
            dx * dx + dy * dy <= maxDistance * maxDistance
        }
    }
}

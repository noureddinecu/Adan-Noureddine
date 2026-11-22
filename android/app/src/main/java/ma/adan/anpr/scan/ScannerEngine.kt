package ma.adan.anpr.scan

import android.content.Context
import android.graphics.Bitmap
import android.util.Log
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import ma.adan.anpr.core.Box
import ma.adan.anpr.core.HitTest
import ma.adan.anpr.core.ImageMath
import ma.adan.anpr.core.PlateText
import ma.adan.anpr.core.PlateVote
import ma.adan.anpr.core.TopK
import ma.adan.anpr.core.Tracker
import ma.adan.anpr.ml.ClipClassifier
import ma.adan.anpr.ml.PlateReader
import ma.adan.anpr.ml.YoloDetector
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.ln

/** A vehicle box shown on screen. */
data class TrackBox(val id: Int, val box: Box, val cls: String)

/** One processed frame, kept for a few seconds so the user can go back to it. */
class FrameSnapshot(val image: Bitmap, val width: Int, val height: Int, val boxes: List<TrackBox>, val timeMs: Long)

data class VehicleResult(
    val trackId: Int,
    val status: Status,
    val vehicleClass: String,
    val plate: PlateText? = null,
    val plateConfidence: Float = 0f,
    val votes: Int = 0,
    val framesRead: Int = 0,
    val makeModel: ClipClassifier.Guess? = null,
    val bodyType: ClipClassifier.Guess? = null,
    val color: ClipClassifier.Guess? = null,
    val vehicleImage: Bitmap? = null,
    val plateImage: Bitmap? = null,
    val timeMs: Long = System.currentTimeMillis(),
) {
    enum class Status { READING, DONE, NOT_FOUND }
}

data class ScannerState(
    val modelsReady: Boolean = false,
    val error: String? = null,
    val hasPlateModel: Boolean = false,
    val hasClip: Boolean = false,
    val frameWidth: Int = 0,
    val frameHeight: Int = 0,
    val boxes: List<TrackBox> = emptyList(),
    val fps: Float = 0f,
    val frozen: Boolean = false,
    val history: List<FrameSnapshot> = emptyList(),
    val historyIndex: Int = -1,
    val selectedId: Int? = null,
    val result: VehicleResult? = null,
)

/**
 * The heart of the app:
 *  1. every camera frame: detect vehicles, follow them, keep the sharpest crops of each
 *  2. when the user taps a vehicle: read its plate from those crops (several frames,
 *     then vote), and guess make / model / colour.
 */
class ScannerEngine(private val context: Context) {
    private class Candidate(val id: Long, val image: Bitmap, val timeMs: Long)

    private class TrackData(var cls: String) {
        val candidates = TopK<Candidate>(CANDIDATES_PER_VEHICLE)
        var lastSeenMs = 0L
    }

    private val _state = MutableStateFlow(ScannerState())
    val state: StateFlow<ScannerState> = _state

    private val readerDispatcher = Executors.newSingleThreadExecutor().asCoroutineDispatcher()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val candidateIds = AtomicLong()

    private var detector: YoloDetector? = null
    private var plateReader: PlateReader? = null
    private var clip: ClipClassifier? = null
    private val tracker = Tracker()
    private val tracks = HashMap<Int, TrackData>()
    private val history = ArrayDeque<FrameSnapshot>()
    private var readJob: Job? = null
    private var lastFrameMs = 0L
    private var fps = 0f

    var formats: Set<PlateText.Format> = PlateText.Format.entries.toSet()

    fun load() = scope.launch(readerDispatcher) {
        try {
            if (!YoloDetector.assetExists(context, VEHICLE_MODEL)) {
                _state.update { it.copy(error = "MISSING_MODEL") }
                return@launch
            }
            detector = YoloDetector(context, VEHICLE_MODEL, 0.35f, YoloDetector.VEHICLE_CLASSES.keys)
            plateReader = PlateReader(context, formats)
            clip = if (YoloDetector.assetExists(context, ClipClassifier.MODEL)) {
                runCatching { ClipClassifier(context) }.onFailure { Log.e(TAG, "CLIP", it) }.getOrNull()
            } else null
            _state.update {
                it.copy(modelsReady = true, hasPlateModel = plateReader?.hasPlateModel == true, hasClip = clip != null)
            }
        } catch (t: Throwable) {
            Log.e(TAG, "load", t)
            _state.update { it.copy(error = t.message ?: t.toString()) }
        }
    }

    /** Called from the camera thread with an upright frame. */
    fun onFrame(frame: Bitmap, timeMs: Long) {
        val det = detector ?: return
        if (_state.value.frozen) return
        val detections = det.detect(frame)
        val seen = synchronized(tracks) {
            val active = tracker.update(detections, timeMs)
            for (t in active) {
                val data = tracks.getOrPut(t.id) { TrackData(className(t.cls)) }
                data.cls = className(t.cls)
                data.lastSeenMs = timeMs
                addCandidate(data, frame, t.box, timeMs)
            }
            // forget vehicles not seen for a while (unless selected)
            val selected = _state.value.selectedId
            tracks.entries.removeAll { (id, d) -> id != selected && timeMs - d.lastSeenMs > KEEP_LOST_MS }
            active.map { TrackBox(it.id, it.box, className(it.cls)) }
        }

        if (lastFrameMs > 0) {
            val inst = 1000f / (timeMs - lastFrameMs).coerceAtLeast(1)
            fps = if (fps == 0f) inst else 0.9f * fps + 0.1f * inst
        }
        lastFrameMs = timeMs

        val snap = FrameSnapshot(thumbnail(frame), frame.width, frame.height, seen, timeMs)
        synchronized(history) {
            history.addLast(snap)
            while (history.size > HISTORY_FRAMES) history.removeFirst()
        }
        _state.update { it.copy(frameWidth = frame.width, frameHeight = frame.height, boxes = seen, fps = fps) }
    }

    /** Tap at image coordinates of the frame currently shown. */
    fun tap(x: Float, y: Float) {
        val st = _state.value
        val boxes = if (st.frozen) st.history.getOrNull(st.historyIndex)?.boxes.orEmpty() else st.boxes
        val hit = HitTest.pick(boxes, { it.box }, x, y, maxDistance = 0.05f * maxOf(st.frameWidth, st.frameHeight))
        if (hit == null) {
            clearSelection()
            return
        }
        select(hit)
    }

    fun clearSelection() {
        readJob?.cancel()
        _state.update { it.copy(selectedId = null, result = null) }
    }

    fun setFrozen(frozen: Boolean) {
        val snaps = synchronized(history) { history.toList() }
        _state.update {
            if (frozen) it.copy(frozen = true, history = snaps, historyIndex = snaps.lastIndex)
            else it.copy(frozen = false, history = emptyList(), historyIndex = -1)
        }
    }

    fun showHistoryFrame(index: Int) = _state.update {
        it.copy(historyIndex = index.coerceIn(0, (it.history.size - 1).coerceAtLeast(0)))
    }

    fun updatePlate(text: String) = _state.update { st ->
        val r = st.result ?: return@update st
        val plate = PlateText.parse(text, formats) ?: PlateText(text.trim(), PlateText.Format.INTERNATIONAL)
        st.copy(result = r.copy(plate = plate, plateConfidence = 1f))
    }

    private fun select(box: TrackBox) {
        readJob?.cancel()
        _state.update {
            it.copy(selectedId = box.id, result = VehicleResult(box.id, VehicleResult.Status.READING, box.cls))
        }
        readJob = scope.launch(readerDispatcher) { readVehicle(box.id) }
    }

    /**
     * Reads the plate from every good crop of the vehicle, new crops included
     * while it is still in view, and votes. Stops when enough frames agree,
     * or when the vehicle is gone and every crop has been read.
     */
    private suspend fun readVehicle(id: Int) {
        val reader = plateReader ?: return
        val done = HashSet<Long>()
        val readings = ArrayList<Pair<PlateText, Float>>()
        val plateImages = HashMap<PlateText, Pair<Float, Bitmap>>()
        var clipFor = -1L
        var attrs: ClipClassifier.Attributes? = null
        var idleSince = 0L

        while (scope.isActive && _state.value.selectedId == id) {
            val (next, best, cls, visible) = synchronized(tracks) {
                val d = tracks[id]
                val c = d?.candidates?.values.orEmpty()
                Quad(c.firstOrNull { it.id !in done }, c.firstOrNull(), d?.cls ?: "car",
                    d != null && System.currentTimeMillis() - d.lastSeenMs < 600 && !_state.value.frozen)
            }

            if (best != null && best.id != clipFor && clip != null) {
                attrs = runCatching { clip!!.classify(best.image, cls) }.getOrNull()
                clipFor = best.id
            }

            if (next != null) {
                done += next.id
                val results = runCatching { reader.read(next.image) }.onFailure { Log.w(TAG, "ocr", it) }.getOrDefault(emptyList())
                // only the most likely reading of each frame votes
                results.firstOrNull()?.let { r ->
                    readings += r.reading.plate to r.reading.conf
                    val old = plateImages[r.reading.plate]
                    if (old == null || r.reading.conf > old.first) plateImages[r.reading.plate] = r.reading.conf to r.plateImage
                }
                idleSince = 0L
            } else if (idleSince == 0L) {
                idleSince = System.currentTimeMillis()
            }

            val vote = PlateVote.vote(readings)
            val agreed = vote != null && vote.votes >= AGREEING_READS && !vote.plate.letterUnknown
            val exhausted = next == null && !visible &&
                (idleSince > 0 && System.currentTimeMillis() - idleSince > 300)
            val finished = agreed || exhausted || done.size >= MAX_READS
            val status = when {
                !finished -> VehicleResult.Status.READING
                vote == null -> VehicleResult.Status.NOT_FOUND
                else -> VehicleResult.Status.DONE
            }
            _state.update { st ->
                if (st.selectedId != id) return@update st
                st.copy(
                    result = VehicleResult(
                        trackId = id, status = status, vehicleClass = cls,
                        plate = vote?.plate, plateConfidence = vote?.confidence ?: 0f,
                        votes = vote?.votes ?: 0, framesRead = done.size,
                        makeModel = attrs?.makeModel, bodyType = attrs?.bodyType, color = attrs?.color,
                        vehicleImage = best?.image, plateImage = vote?.let { plateImages[it.plate]?.second },
                    )
                )
            }
            if (finished) return
            if (next == null) delay(120)
        }
    }

    private fun addCandidate(data: TrackData, frame: Bitmap, box: Box, timeMs: Long) {
        if (box.width < MIN_VEHICLE_WIDTH) return
        val b = box.expand(0.05f).clip(frame.width, frame.height)
        val x = b.x0.toInt()
        val y = b.y0.toInt()
        val w = b.x1.toInt() - x
        val h = b.y1.toInt() - y
        if (w < 16 || h < 16) return
        // Measure sharpness on a small copy of the lower part (where the plate is).
        val probeW = 160
        val probeH = maxOf(8, (h * 2 / 3) * probeW / w)
        val lower = Bitmap.createBitmap(frame, x, y + h / 3, w, h - h / 3)
        val probe = Bitmap.createScaledBitmap(lower, probeW, probeH, true)
        val px = IntArray(probeW * probeH)
        probe.getPixels(px, 0, probeW, 0, 0, probeW, probeH)
        val sharp = ImageMath.sharpness(IntArray(px.size) { ImageMath.luma(px[it]) }, probeW, probeH)
        var score = sharp * ln(1f + w.toFloat() * h)
        if (box.x0 <= 2 || box.y0 <= 2 || box.x1 >= frame.width - 3 || box.y1 >= frame.height - 3) score *= 0.4f
        if (score <= data.candidates.bestScore * 0.2f && data.candidates.size >= CANDIDATES_PER_VEHICLE) return
        val crop = Bitmap.createBitmap(frame, x, y, w, h)
        data.candidates.offer(score, Candidate(candidateIds.incrementAndGet(), crop, timeMs))
    }

    private fun thumbnail(frame: Bitmap): Bitmap {
        val s = THUMB_WIDTH.toFloat() / frame.width
        if (s >= 1f) return frame.copy(Bitmap.Config.RGB_565, false)
        return Bitmap.createScaledBitmap(frame, THUMB_WIDTH, (frame.height * s).toInt(), true)
            .let { if (it.config == Bitmap.Config.RGB_565) it else it.copy(Bitmap.Config.RGB_565, false) }
    }

    fun close() {
        readJob?.cancel()
        scope.launch(readerDispatcher) {
            detector?.close(); plateReader?.close(); clip?.close()
        }
    }

    private data class Quad<A, B, C, D>(val a: A, val b: B, val c: C, val d: D)

    companion object {
        private const val TAG = "ScannerEngine"
        const val VEHICLE_MODEL = "vehicles.onnx"
        private const val CANDIDATES_PER_VEHICLE = 6
        private const val MIN_VEHICLE_WIDTH = 60f
        private const val AGREEING_READS = 3
        private const val MAX_READS = 20
        private const val KEEP_LOST_MS = 15_000L
        private const val HISTORY_FRAMES = 45
        private const val THUMB_WIDTH = 800

        fun className(cls: Int) = YoloDetector.VEHICLE_CLASSES[cls] ?: "car"
    }
}

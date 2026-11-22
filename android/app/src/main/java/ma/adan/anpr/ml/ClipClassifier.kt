package ma.adan.anpr.ml

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.content.Context
import android.graphics.Bitmap
import org.json.JSONObject
import java.nio.FloatBuffer
import kotlin.math.exp
import kotlin.math.sqrt

/**
 * Make / model, body type and colour with CLIP, fully offline.
 *
 * The image encoder runs on the phone; the text side (one embedding per label,
 * e.g. "a photo of a Dacia Logan") is computed once on a PC by
 * tools/export_models.py and shipped in clip_labels.json.
 */
class ClipClassifier(context: Context) : AutoCloseable {
    data class Guess(val label: String?, val conf: Float)
    data class Attributes(val makeModel: Guess, val bodyType: Guess, val color: Guess)

    private class Group(val labels: List<String>, val embeddings: Array<FloatArray>)

    private val env = OrtEnvironment.getEnvironment()
    private val session: OrtSession
    private val size: Int
    private val mean: FloatArray
    private val std: FloatArray
    private val logitScale: Float
    private val minConf: Float
    private val squash: Boolean
    private val groups = HashMap<String, Group>()

    init {
        session = Ort.session(env, context, MODEL, threads = 2)
        val json = JSONObject(context.assets.open(LABELS).bufferedReader().use { it.readText() })
        size = json.getInt("image_size")
        mean = json.getJSONArray("mean").let { a -> FloatArray(3) { a.getDouble(it).toFloat() } }
        std = json.getJSONArray("std").let { a -> FloatArray(3) { a.getDouble(it).toFloat() } }
        logitScale = json.optDouble("logit_scale", 100.0).toFloat()
        minConf = json.optDouble("min_confidence", 0.2).toFloat()
        squash = json.optString("resize_mode", "shortest") == "squash"
        val g = json.getJSONObject("groups")
        for (key in g.keys()) {
            val o = g.getJSONObject(key)
            val labels = o.getJSONArray("labels").let { a -> List(a.length()) { a.getString(it) } }
            val emb = o.getJSONArray("embeddings").let { a ->
                Array(a.length()) { i -> a.getJSONArray(i).let { r -> FloatArray(r.length()) { r.getDouble(it).toFloat() } } }
            }
            groups[key] = Group(labels, emb)
        }
    }

    @Synchronized
    fun classify(vehicle: Bitmap, vehicleClass: String): Attributes {
        val emb = embed(vehicle)
        fun best(key: String): Guess {
            val g = groups[key] ?: return Guess(null, 0f)
            val logits = g.embeddings.map { e -> logitScale * dot(emb, e) }
            val m = logits.max()
            val ex = logits.map { exp((it - m).toDouble()) }
            val sum = ex.sum()
            val i = logits.indices.maxBy { logits[it] }
            val p = (ex[i] / sum).toFloat()
            return if (p >= minConf) Guess(g.labels[i], p) else Guess(null, p)
        }
        val make = if (vehicleClass == "car" || vehicleClass == "truck") best("make_model") else Guess(null, 0f)
        val body = if (vehicleClass == "car") best("body_type") else Guess(null, 0f)
        return Attributes(make, body, best("color"))
    }

    /** Resize (short side, or squash), centre crop, normalise, NCHW. */
    private fun embed(src: Bitmap): FloatArray {
        val s = size.toFloat() / minOf(src.width, src.height)
        val rw = if (squash) size else maxOf(size, (src.width * s).toInt())
        val rh = if (squash) size else maxOf(size, (src.height * s).toInt())
        val resized = Bitmap.createScaledBitmap(src, rw, rh, true)
        val px = IntArray(size * size)
        resized.getPixels(px, 0, size, (rw - size) / 2, (rh - size) / 2, size, size)
        val plane = size * size
        val data = FloatArray(3 * plane)
        for (i in 0 until plane) {
            val p = px[i]
            data[i] = (((p shr 16) and 0xFF) / 255f - mean[0]) / std[0]
            data[plane + i] = (((p shr 8) and 0xFF) / 255f - mean[1]) / std[1]
            data[2 * plane + i] = ((p and 0xFF) / 255f - mean[2]) / std[2]
        }
        val name = session.inputNames.first()
        OnnxTensor.createTensor(env, FloatBuffer.wrap(data), longArrayOf(1, 3, size.toLong(), size.toLong())).use { t ->
            session.run(mapOf(name to t)).use { r ->
                @Suppress("UNCHECKED_CAST")
                val v = (r[0].value as Array<FloatArray>)[0]
                val n = sqrt(v.fold(0f) { a, x -> a + x * x }).coerceAtLeast(1e-6f)
                return FloatArray(v.size) { v[it] / n }
            }
        }
    }

    private fun dot(a: FloatArray, b: FloatArray): Float {
        var s = 0f
        for (i in a.indices) s += a[i] * b[i]
        return s
    }

    override fun close() = session.close()

    companion object {
        const val MODEL = "clip_image.onnx"
        const val LABELS = "clip_labels.json"
    }
}

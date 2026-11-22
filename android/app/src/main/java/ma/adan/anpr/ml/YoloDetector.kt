package ma.adan.anpr.ml

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.util.Log
import ma.adan.anpr.core.Detection
import ma.adan.anpr.core.Letterbox
import ma.adan.anpr.core.YoloDecode
import java.nio.FloatBuffer

/** Runs a YOLO model exported to ONNX (see tools/export_models.py). */
class YoloDetector(
    context: Context,
    assetName: String,
    private val minScore: Float,
    private val allowedClasses: Set<Int>? = null,
    threads: Int = 4,
) : AutoCloseable {
    private val env = OrtEnvironment.getEnvironment()
    private val session: OrtSession = Ort.session(env, context, assetName, threads)
    private val inputName = session.inputNames.first()
    private val inputSize: Int
    private val input: FloatArray
    private val pixels: IntArray
    private val square: Bitmap
    private val canvas: Canvas
    private val paint = Paint(Paint.FILTER_BITMAP_FLAG)

    init {
        // [1, 3, H, W]; dynamic sizes show up as -1
        val shape = (session.inputInfo.getValue(inputName).info as ai.onnxruntime.TensorInfo).shape
        inputSize = shape.getOrNull(2)?.toInt()?.takeIf { it > 0 } ?: 640
        input = FloatArray(3 * inputSize * inputSize)
        pixels = IntArray(inputSize * inputSize)
        square = Bitmap.createBitmap(inputSize, inputSize, Bitmap.Config.ARGB_8888)
        canvas = Canvas(square)
    }

    /** Detections in the coordinates of [bitmap]. */
    @Synchronized
    fun detect(bitmap: Bitmap): List<Detection> {
        val lb = Letterbox.of(bitmap.width, bitmap.height, inputSize)
        canvas.drawColor(Color.rgb(114, 114, 114))
        val dst = RectF(lb.padX, lb.padY, lb.padX + bitmap.width * lb.scale, lb.padY + bitmap.height * lb.scale)
        canvas.drawBitmap(bitmap, null, dst, paint)
        square.getPixels(pixels, 0, inputSize, 0, 0, inputSize, inputSize)
        val plane = inputSize * inputSize
        for (i in 0 until plane) {
            val p = pixels[i]
            input[i] = ((p shr 16) and 0xFF) / 255f
            input[plane + i] = ((p shr 8) and 0xFF) / 255f
            input[2 * plane + i] = (p and 0xFF) / 255f
        }
        val dims = longArrayOf(1, 3, inputSize.toLong(), inputSize.toLong())
        OnnxTensor.createTensor(env, FloatBuffer.wrap(input), dims).use { t ->
            session.run(mapOf(inputName to t)).use { r ->
                val out = r[0] as OnnxTensor
                val shape = out.info.shape.map { it.toInt() }.toIntArray()
                val buf = out.floatBuffer
                val data = FloatArray(buf.remaining()).also { buf.get(it) }
                return YoloDecode.decode(data, shape, inputSize, minScore, allowedClasses).map {
                    it.copy(box = lb.toImage(it.box).clip(bitmap.width, bitmap.height))
                }.filter { it.box.width > 4 && it.box.height > 4 }
            }
        }
    }

    override fun close() = session.close()

    companion object {
        fun assetExists(context: Context, name: String) =
            runCatching { context.assets.open(name).close() }.isSuccess

        /** COCO ids of the stock YOLO models. */
        val VEHICLE_CLASSES = mapOf(2 to "car", 3 to "motorcycle", 5 to "bus", 7 to "truck")
    }
}

internal object Ort {
    /** Loads an ONNX model from assets, using the XNNPACK accelerator when available. */
    fun session(env: OrtEnvironment, context: Context, asset: String, threads: Int): OrtSession {
        val bytes = context.assets.open(asset).use { it.readBytes() }
        val withXnn = runCatching {
            val opts = OrtSession.SessionOptions().apply {
                addXnnpack(mapOf("intra_op_num_threads" to threads.toString()))
                setIntraOpNumThreads(1)
            }
            env.createSession(bytes, opts)
        }
        withXnn.exceptionOrNull()?.let { Log.w("Ort", "XNNPACK unavailable for $asset, using default CPU", it) }
        return withXnn.getOrElse {
            env.createSession(bytes, OrtSession.SessionOptions().apply { setIntraOpNumThreads(threads) })
        }
    }
}

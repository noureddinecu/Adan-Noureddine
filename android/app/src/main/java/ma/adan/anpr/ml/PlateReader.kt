package ma.adan.anpr.ml

import android.content.Context
import android.graphics.Bitmap
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import ma.adan.anpr.core.Box
import ma.adan.anpr.core.OcrWord
import ma.adan.anpr.core.PlateAssembler
import ma.adan.anpr.core.PlateReading
import ma.adan.anpr.core.PlateText
import java.util.concurrent.TimeUnit

/** Finds and reads the plate on a picture of one vehicle. */
class PlateReader(context: Context, formats: Set<PlateText.Format>) : AutoCloseable {
    /** Optional dedicated plate detector; without it the lower part of the car is searched. */
    private val plateDetector: YoloDetector? =
        if (YoloDetector.assetExists(context, PLATE_MODEL)) YoloDetector(context, PLATE_MODEL, 0.25f, threads = 2) else null
    private val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
    private val letters = LetterReader(context)
    private val formats = formats

    val hasPlateModel get() = plateDetector != null

    data class Result(val reading: PlateReading, val plateImage: Bitmap)

    fun read(vehicle: Bitmap): List<Result> {
        val out = ArrayList<Result>()
        for (region in regions(vehicle)) {
            val img = upscale(region.first, region.second)
            val text = Tasks.await(recognizer.process(InputImage.fromBitmap(img, 0)), 5, TimeUnit.SECONDS)
            val lines = text.textBlocks.flatMap { it.lines }.map { line ->
                line.elements.mapNotNull { e ->
                    val r = e.boundingBox ?: return@mapNotNull null
                    OcrWord(e.text, Box(r.left.toFloat(), r.top.toFloat(), r.right.toFloat(), r.bottom.toFloat()),
                        e.confidence.takeIf { it > 0f } ?: 0.7f)
                }
            }
            val assembler = PlateAssembler(formats) { gap -> crop(img, gap.expand(0f, 0.1f))?.let(letters::read) }
            for (r in assembler.assemble(lines)) {
                val plateImg = crop(img, r.box.expand(0.12f, 0.25f)) ?: continue
                // A tight plate crop is more trustworthy than text found anywhere on the car.
                val conf = if (region.second) r.conf else r.conf * 0.8f
                out += Result(r.copy(conf = conf), plateImg)
            }
        }
        return out
    }

    /** (image, isTightPlateCrop) */
    private fun regions(vehicle: Bitmap): List<Pair<Bitmap, Boolean>> {
        val found = plateDetector?.detect(vehicle)?.sortedByDescending { it.score }?.take(2).orEmpty()
            .mapNotNull { d -> crop(vehicle, d.box.expand(0.06f, 0.15f))?.let { it to true } }
        if (found.isNotEmpty()) return found
        val y0 = (vehicle.height * 0.35f).toInt()
        return listOf(Bitmap.createBitmap(vehicle, 0, y0, vehicle.width, vehicle.height - y0) to false)
    }

    private fun upscale(bmp: Bitmap, tight: Boolean): Bitmap {
        val scale = if (tight) (96f / bmp.height).coerceIn(1f, 6f) else (960f / bmp.width).coerceIn(1f, 3f)
        if (scale <= 1.05f) return bmp
        return Bitmap.createScaledBitmap(bmp, (bmp.width * scale).toInt(), (bmp.height * scale).toInt(), true)
    }

    override fun close() {
        recognizer.close()
        plateDetector?.close()
    }

    companion object {
        const val PLATE_MODEL = "plates.onnx"

        fun crop(src: Bitmap, box: Box): Bitmap? {
            val b = box.clip(src.width, src.height)
            val x = b.x0.toInt()
            val y = b.y0.toInt()
            val w = (b.x1.toInt() - x)
            val h = (b.y1.toInt() - y)
            if (w < 4 || h < 4) return null
            return Bitmap.createBitmap(src, x, y, w, h)
        }
    }
}

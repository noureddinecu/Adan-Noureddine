package ma.adan.anpr.ml

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import ma.adan.anpr.core.ImageMath
import ma.adan.anpr.core.PlateText

/**
 * Recognises the Arabic letter of a Moroccan plate by template matching.
 *
 * The phone's OCR does not read Arabic, but a plate only uses a handful of
 * letters, so comparing the shape with reference images works well enough.
 * Templates are drawn with the phone's Arabic fonts; real crops of plate
 * letters can be added to assets/letters/ (file name starts with the letter,
 * e.g. "ب_1.png") to improve accuracy.
 */
class LetterReader(context: Context) {
    private data class Template(val letter: Char, val glyph: FloatArray)

    private val templates = ArrayList<Template>()

    init {
        val forms = mapOf(
            'أ' to listOf("أ", "ا"), 'ب' to listOf("ب"), 'د' to listOf("د"), 'ه' to listOf("هـ", "ه"),
            'و' to listOf("و"), 'ط' to listOf("ط"), 'ج' to listOf("ج"), 'ش' to listOf("ش"), 'م' to listOf("م"),
        )
        val faces = listOf(
            Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD),
            Typeface.create(Typeface.SANS_SERIF, Typeface.NORMAL),
            Typeface.create(Typeface.SERIF, Typeface.BOLD),
        )
        for ((letter, texts) in forms) for (t in texts) for (face in faces) {
            render(t, face)?.let { templates += Template(letter, it) }
        }
        // Optional real-world samples
        context.assets.list("letters")?.forEach { name ->
            val letter = name.firstOrNull() ?: return@forEach
            if (letter !in PlateText.MOROCCAN_LETTERS) return@forEach
            context.assets.open("letters/$name").use { BitmapFactory.decodeStream(it) }?.let { bmp ->
                glyphOf(bmp, isolate = false)?.let { templates += Template(letter, it) }
            }
        }
    }

    /** Letter and a 0..1 confidence, or null when nothing looks like a letter. */
    fun read(gap: Bitmap): Pair<Char, Float>? {
        val glyph = glyphOf(gap, isolate = true) ?: return null
        val best = HashMap<Char, Float>()
        for (t in templates) {
            val s = ImageMath.correlation(glyph, t.glyph)
            if (s > (best[t.letter] ?: -1f)) best[t.letter] = s
        }
        val ranked = best.entries.sortedByDescending { it.value }
        val top = ranked.firstOrNull() ?: return null
        if (top.value < 0.35f) return null
        val margin = top.value - (ranked.getOrNull(1)?.value ?: 0f)
        val conf = ((top.value - 0.35f) / 0.45f).coerceIn(0f, 1f) * (0.6f + 0.4f * (margin / 0.15f).coerceAtMost(1f))
        return top.key to conf
    }

    private fun glyphOf(bmp: Bitmap, isolate: Boolean): FloatArray? {
        val w = bmp.width
        val h = bmp.height
        if (w < 4 || h < 4) return null
        val px = IntArray(w * h)
        bmp.getPixels(px, 0, w, 0, 0, w, h)
        val gray = IntArray(px.size) { ImageMath.luma(px[it]) }
        val mask = ImageMath.inkMask(gray)
        val cols = if (isolate) ImageMath.letterColumns(mask, w, h) ?: return null else 0 until w
        return ImageMath.normalizedGlyph(mask, w, h, cols)
    }

    private fun render(text: String, face: Typeface): FloatArray? {
        val size = 96
        val bmp = Bitmap.createBitmap(size * 2, size * 2, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        c.drawColor(Color.WHITE)
        val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.BLACK; textSize = size.toFloat(); typeface = face }
        c.drawText(text, size * 0.4f, size * 1.3f, p)
        return glyphOf(bmp, isolate = false).also { bmp.recycle() }
    }
}

package ma.adan.anpr.core

/** A word returned by the OCR engine, with its position in the image. */
data class OcrWord(val text: String, val box: Box, val conf: Float)

data class PlateReading(val plate: PlateText, val conf: Float, val box: Box)

/**
 * Builds plate readings from OCR words.
 *
 * The OCR engine on the phone reads digits and Latin letters but not Arabic.
 * For Moroccan plates we therefore take the two digit groups it found, and
 * hand the space between them (where the Arabic letter is) to [letterReader].
 */
class PlateAssembler(
    private val formats: Set<PlateText.Format> = PlateText.Format.entries.toSet(),
    /** Reads the Arabic letter inside the given image area: letter + confidence, or null. */
    private val letterReader: ((Box) -> Pair<Char, Float>?)? = null,
) {
    fun assemble(lines: List<List<OcrWord>>): List<PlateReading> {
        val found = LinkedHashMap<PlateText, PlateReading>()
        fun keep(r: PlateReading?) {
            if (r == null) return
            val old = found[r.plate]
            if (old == null || r.conf > old.conf) found[r.plate] = r
        }

        for (line in lines) {
            val words = line.sortedBy { it.box.x0 }
            if (words.isEmpty()) continue
            val lineBox = union(words.map { it.box })
            val lineConf = words.map { it.conf }.average().toFloat()

            // 1. The whole line as text (Latin letter on the plate, or a real Arabic letter).
            PlateText.parse(words.joinToString(" ") { it.text }, formats)?.let { keep(PlateReading(it, lineConf, lineBox)) }
            if (PlateText.Format.INTERNATIONAL in formats) {
                for (w in words) PlateText.parseInternational(w.text)?.let { keep(PlateReading(it, w.conf, w.box)) }
            }
            // 2. Two digit groups with the Arabic letter between them.
            if (PlateText.Format.MOROCCO in formats) moroccanFromGap(words).forEach(::keep)
        }
        return found.values.sortedWith(
            compareByDescending<PlateReading> { it.plate.format == PlateText.Format.MOROCCO && !it.plate.letterUnknown }
                .thenByDescending { it.conf }
        )
    }

    private fun moroccanFromGap(words: List<OcrWord>): List<PlateReading> {
        val digitWords = words.filter { isDigitGroup(it) }
        val out = ArrayList<PlateReading>()
        for (i in 0 until digitWords.size - 1) {
            val a = digitWords[i]
            val b = digitWords[i + 1]
            val h = maxOf(a.box.height, b.box.height)
            val gapW = b.box.x0 - a.box.x1
            if (gapW < h * 0.25f || gapW > h * 4f) continue
            val gap = Box(a.box.x1, minOf(a.box.y0, b.box.y0), b.box.x0, maxOf(a.box.y1, b.box.y1))
            val letter = letterReader?.invoke(gap)
            val ch = letter?.first ?: PlateText.UNKNOWN_LETTER
            val letterConf = letter?.second ?: 0.3f
            val plate = PlateText.moroccan(digits(a.text), ch, digits(b.text)) ?: continue
            val conf = (a.conf + b.conf) / 2f * (0.5f + 0.5f * letterConf)
            out += PlateReading(plate, conf, union(listOf(a.box, b.box)))
        }
        return out
    }

    companion object {
        private val DIGIT_LOOKALIKES = mapOf('O' to '0', 'o' to '0', 'D' to '0', 'Q' to '0', 'S' to '5', 'Z' to '2', 'B' to '8', 'G' to '6')

        fun digits(text: String): String =
            PlateText.normalize(text).map { DIGIT_LOOKALIKES[it] ?: it }.filter { it in '0'..'9' }.joinToString("")

        /** Mostly digits, and not a lone vertical bar read as "1". */
        fun isDigitGroup(w: OcrWord): Boolean {
            val t = PlateText.normalize(w.text).filterNot { it.isWhitespace() }
            if (t.isEmpty()) return false
            val d = t.count { it in '0'..'9' }
            if (d == 0 || d < t.length * 0.6f) return false
            val bar = t.length == 1 && t[0] == '1' && w.box.width < w.box.height * 0.3f
            return !bar
        }

        fun union(boxes: List<Box>) = Box(
            boxes.minOf { it.x0 }, boxes.minOf { it.y0 }, boxes.maxOf { it.x1 }, boxes.maxOf { it.y1 },
        )
    }
}

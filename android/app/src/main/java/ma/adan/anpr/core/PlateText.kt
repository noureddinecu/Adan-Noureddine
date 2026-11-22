package ma.adan.anpr.core

/**
 * Turns raw OCR text into a clean plate number.
 *
 * Moroccan plates read `12345 | ب | 6`: a serial number (1-5 digits), one Arabic
 * letter and the prefecture code (1-89). OCR often returns the parts in reverse
 * order, reads the vertical bars as `1` or `I`, or prints Arabic-Indic digits,
 * so all of these are accepted.
 *
 * International plates: 4-10 Latin letters/digits with at least one of each.
 */
data class PlateText(val text: String, val format: Format) {
    enum class Format { MOROCCO, INTERNATIONAL }

    /** Letter shown when the Arabic letter could not be recognised. */
    val letterUnknown get() = format == Format.MOROCCO && text.contains(UNKNOWN_LETTER)

    /** Same plate written with Latin letters only (for file names, search). */
    fun ascii(): String = text.map { ARABIC_TO_LATIN[it] ?: it.toString() }.joinToString("")

    companion object {
        const val MOROCCAN_LETTERS = "أبدهوطجشم"
        const val UNKNOWN_LETTER = '؟'

        val ARABIC_TO_LATIN = mapOf(
            'أ' to "A", 'ب' to "B", 'د' to "D", 'ه' to "H", 'و' to "W",
            'ط' to "T", 'ج' to "J", 'ش' to "CH", 'م' to "M",
        )
        private val LATIN_TO_ARABIC = mapOf(
            'A' to 'أ', 'B' to 'ب', 'D' to 'د', 'H' to 'ه', 'E' to 'ه',
            'W' to 'و', 'T' to 'ط', 'J' to 'ج',
        )
        private val LETTER_ALIASES = mapOf(
            'ا' to 'أ', 'إ' to 'أ', 'آ' to 'أ', 'ٱ' to 'أ',
            'ة' to 'ه', 'ھ' to 'ه', 'ہ' to 'ه', 'ۀ' to 'ه', 'ؤ' to 'و',
        )
        private val BARS = Regex("[|Il!/\\\\\\[\\](){}丨]")
        private val ARABIC_MARKS = Regex("[\\u0640\\u064B-\\u065F\\u0670]")

        fun normalize(raw: String): String {
            val sb = StringBuilder(raw.length)
            for (c in ARABIC_MARKS.replace(raw, "")) {
                sb.append(
                    when (c) {
                        in '٠'..'٩' -> '0' + (c - '٠')
                        in '۰'..'۹' -> '0' + (c - '۰')
                        else -> LETTER_ALIASES[c] ?: c
                    }
                )
            }
            return sb.toString()
        }

        fun parse(raw: String, formats: Set<Format> = Format.entries.toSet()): PlateText? {
            if (Format.MOROCCO in formats) parseMoroccan(raw)?.let { return it }
            if (Format.INTERNATIONAL in formats) return parseInternational(raw)
            return null
        }

        fun parseMoroccan(raw: String): PlateText? {
            val text = BARS.replace(normalize(raw), " ")
            val letters = text.indices.filter { text[it] in MOROCCAN_LETTERS || text[it] == UNKNOWN_LETTER }
            if (letters.size == 1) {
                val i = letters[0]
                val left = text.substring(0, i).filter { it.isAsciiDigit() }
                val right = text.substring(i + 1).filter { it.isAsciiDigit() }
                return if (left.isNotEmpty() && right.isNotEmpty()) resolve(left, text[i], right) else null
            }
            // Letter read as a Latin character: "12345 B 6"
            val compact = text.uppercase().filterNot { it.isWhitespace() }
            val m = Regex("(\\d{1,6})([ABDHEWTJ])(\\d{1,3})").matchEntire(compact) ?: return null
            return resolve(m.groupValues[1], LATIN_TO_ARABIC.getValue(m.groupValues[2][0]), m.groupValues[3])
        }

        /** Builds a Moroccan plate from its three parts (used when the letter was read separately). */
        fun moroccan(serialDigits: String, letter: Char, regionDigits: String): PlateText? =
            resolve(serialDigits.filter { it.isAsciiDigit() }, letter, regionDigits.filter { it.isAsciiDigit() })

        fun parseInternational(raw: String): PlateText? {
            val text = normalize(raw).uppercase().filter { it in 'A'..'Z' || it.isAsciiDigit() }
            if (text.length !in 4..10) return null
            if (text.none { it.isAsciiDigit() } || text.none { it in 'A'..'Z' }) return null
            return PlateText(text, Format.INTERNATIONAL)
        }

        private fun Char.isAsciiDigit() = this in '0'..'9'

        /** Ways to undo a bar misread as '1'. Stripping next to the letter is cheap. */
        private fun variants(d: String, adjacentIsEnd: Boolean): List<Pair<String, Float>> {
            val out = mutableListOf(d to 0f)
            if (d.length < 2) return out
            val near = if (adjacentIsEnd) d.last() else d.first()
            val far = if (adjacentIsEnd) d.first() else d.last()
            if (near == '1') out += (if (adjacentIsEnd) d.dropLast(1) else d.drop(1)) to 1f
            if (far == '1') out += (if (adjacentIsEnd) d.drop(1) else d.dropLast(1)) to 3f
            if (near == '1' && far == '1' && d.length > 2) out += d.substring(1, d.length - 1) to 4f
            return out
        }

        private fun validSerial(s: String) = s.length in 1..5 && s.toInt() > 0
        private fun validRegion(s: String) = s.length in 1..2 && s.toInt() in 1..89

        private fun resolve(left: String, letter: Char, right: String): PlateText? {
            if (left.isEmpty() || right.isEmpty()) return null
            var best: Triple<Float, String, String>? = null
            for ((lv, lc) in variants(left, adjacentIsEnd = true)) {
                for ((rv, rc) in variants(right, adjacentIsEnd = false)) {
                    if (lv.isEmpty() || rv.isEmpty()) continue
                    for ((swapped, pair) in listOf(lv to rv, rv to lv).withIndex()) {
                        val (serial, region) = pair
                        if (!validSerial(serial) || !validRegion(region)) continue
                        // lower cost wins; on a tie the longer serial wins
                        // Bars come in pairs: if both bars next to the letter were read
                        // as "1", removing both is more likely than removing just one.
                        val stripCost = if (lc == 1f && rc == 1f) 0.8f else lc + rc
                        val cost = stripCost + 0.5f * swapped - serial.length * 0.01f
                        if (best == null || cost < best.first) best = Triple(cost, serial, region)
                    }
                }
            }
            val (_, serial, region) = best ?: return null
            return PlateText("$serial | $letter | ${region.toInt()}", Format.MOROCCO)
        }
    }
}

/** Combines the readings of several frames into one answer. */
object PlateVote {
    data class Result(val plate: PlateText, val votes: Int, val total: Int, val confidence: Float)

    /**
     * Readings are grouped by their digits (the Arabic letter is the least reliable
     * part), the group with the highest total confidence wins, and inside it the
     * most supported known letter is used.
     */
    fun vote(readings: List<Pair<PlateText, Float>>): Result? {
        if (readings.isEmpty()) return null
        fun key(p: PlateText) =
            if (p.format == PlateText.Format.MOROCCO) p.text.replace(Regex("\\| . \\|"), "| ? |") else p.text

        val groups = readings.groupBy { key(it.first) }
        val (_, members) = groups.entries.maxWith(
            compareBy({ e -> e.value.sumOf { it.second.coerceAtLeast(0.05f).toDouble() } }, { it.value.size })
        )
        val perPlate = members.groupBy { it.first }
        val known = perPlate.filterKeys { !it.letterUnknown }
        val pool = known.ifEmpty { perPlate }
        val winner = pool.maxWith(
            compareBy({ e -> e.value.sumOf { it.second.coerceAtLeast(0.05f).toDouble() } }, { it.value.size })
        ).key

        val n = members.size
        val agreement = n.toFloat() / readings.size
        val meanConf = (members.sumOf { it.second.coerceAtLeast(0.05f).toDouble() } / n).toFloat().coerceAtMost(1f)
        return Result(winner, n, readings.size, meanConf * (0.5f + 0.5f * agreement))
    }
}

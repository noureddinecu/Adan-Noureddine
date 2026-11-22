package ma.adan.anpr.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PlateTextTest {
    private fun mo(raw: String) = PlateText.parseMoroccan(raw)?.text

    @Test fun moroccanBasic() = assertEquals("12345 | ب | 6", mo("12345 | ب | 6"))

    @Test fun moroccanReversedByRightToLeftOcr() = assertEquals("12345 | ب | 6", mo("6 | ب | 12345"))

    @Test fun moroccanArabicIndicDigits() = assertEquals("12345 | د | 26", mo("١٢٣٤٥ د ٢٦"))

    @Test fun moroccanBarsReadAsOne() {
        // bars read as "1" next to the letter on both sides
        assertEquals("12345 | أ | 6", mo("123451أ16"))
    }

    @Test fun moroccanBarsReadAsLetters() = assertEquals("8421 | و | 40", mo("8421 I و l 40"))

    @Test fun moroccanLetterAliasesAndTatweel() {
        assertEquals("777 | أ | 1", mo("777 ا 1"))
        assertEquals("777 | ه | 1", mo("777 هـ 1"))
    }

    @Test fun moroccanLatinLetter() = assertEquals("4521 | ب | 33", mo("4521 B 33"))

    @Test fun moroccanRejectsBadRegion() {
        assertNull(mo("12345 ب 95"))
        assertNull(mo("123456789 ب 6"))
        assertNull(mo("ب 12"))
    }

    @Test fun international() {
        assertEquals("AB123CD", PlateText.parseInternational("AB-123-CD")?.text)
        assertEquals("KDA482X", PlateText.parseInternational("KDA 482X")?.text)
        assertNull(PlateText.parseInternational("123456"))   // no letter
        assertNull(PlateText.parseInternational("TAXI"))     // no digit
        assertNull(PlateText.parseInternational("A1"))       // too short
    }

    @Test fun parsePrefersMoroccanWhenEnabled() {
        val p = PlateText.parse("12345 ب 6")!!
        assertEquals(PlateText.Format.MOROCCO, p.format)
        val q = PlateText.parse("AB123CD", setOf(PlateText.Format.MOROCCO))
        assertNull(q)
    }

    @Test fun ascii() = assertEquals("12345 | B | 6", PlateText("12345 | ب | 6", PlateText.Format.MOROCCO).ascii())

    @Test fun unknownLetter() {
        val p = PlateText.moroccan("12345", PlateText.UNKNOWN_LETTER, "6")!!
        assertTrue(p.letterUnknown)
    }
}

class PlateVoteTest {
    private fun m(s: String) = PlateText(s, PlateText.Format.MOROCCO)

    @Test fun majorityWins() {
        val r = PlateVote.vote(listOf(m("12345 | ب | 6") to 0.9f, m("12346 | ب | 6") to 0.95f, m("12345 | ب | 6") to 0.8f))!!
        assertEquals("12345 | ب | 6", r.plate.text)
        assertEquals(2, r.votes)
        assertEquals(3, r.total)
    }

    @Test fun knownLetterReplacesUnknownWithSameDigits() {
        val r = PlateVote.vote(
            listOf(m("12345 | ؟ | 6") to 0.9f, m("12345 | ؟ | 6") to 0.9f, m("12345 | د | 6") to 0.5f, m("999 | أ | 1") to 0.9f)
        )!!
        assertEquals("12345 | د | 6", r.plate.text)
        assertEquals(3, r.votes)
    }

    @Test fun empty() = assertNull(PlateVote.vote(emptyList()))
}

package ma.adan.anpr.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TrackerTest {
    private fun car(x: Float, y: Float = 100f, w: Float = 120f, h: Float = 80f, cls: Int = 2) =
        Detection(Box(x, y, x + w, y + h), cls, 0.9f)

    @Test fun keepsIdForFastCarWithNoOverlap() {
        val t = Tracker()
        // moves 150 px per frame: wider than the car, boxes never overlap
        val ids = (0 until 6).map { i -> t.update(listOf(car(i * 150f)), i * 33L).single().id }
        assertEquals(1, ids.toSet().size)
    }

    @Test fun twoCarsKeepTheirOwnIds() {
        val t = Tracker()
        var a = -1
        var b = -1
        for (i in 0 until 8) {
            val seen = t.update(listOf(car(50f + i * 40f, 100f), car(600f - i * 40f, 400f)), i * 33L)
            val top = seen.first { it.box.y0 < 200f }
            val bottom = seen.first { it.box.y0 > 200f }
            if (i == 0) { a = top.id; b = bottom.id }
            assertEquals(a, top.id)
            assertEquals(b, bottom.id)
        }
        assertNotEquals(a, b)
    }

    @Test fun survivesMissedFramesThenExpires() {
        val t = Tracker(maxMissed = 3)
        val id = t.update(listOf(car(0f)), 0).single().id
        t.update(emptyList(), 33)
        t.update(emptyList(), 66)
        assertEquals(id, t.update(listOf(car(30f)), 99).single().id)
        repeat(4) { t.update(emptyList(), 200L + it) }
        assertTrue(t.active.isEmpty())
    }

    @Test fun classIsMajorityVote() {
        val t = Tracker()
        t.update(listOf(car(0f, cls = 2)), 0)
        t.update(listOf(car(10f, cls = 7)), 33)
        val tr = t.update(listOf(car(20f, cls = 2)), 66).single()
        assertEquals(2, tr.cls)
    }

    @Test fun topKKeepsBest() {
        val k = TopK<String>(2)
        k.offer(1f, "a"); k.offer(3f, "b")
        val r = k.offer(2f, "c")
        assertEquals("a", r.dropped)
        assertEquals(listOf("b", "c"), k.values)
        assertEquals(false, k.offer(0.5f, "d").accepted)
        assertEquals("b", k.best)
    }

    @Test fun hitTestPicksSmallestBoxUnderFinger() {
        val big = Box(0f, 0f, 500f, 500f)
        val small = Box(100f, 100f, 200f, 200f)
        assertEquals(small, HitTest.pick(listOf(big, small), { it }, 150f, 150f))
        assertEquals(big, HitTest.pick(listOf(big, small), { it }, 400f, 400f))
        assertEquals(small, HitTest.pick(listOf(small), { it }, 230f, 150f)) // near the edge
        assertNull(HitTest.pick(listOf(small), { it }, 900f, 900f))
    }

    @Test fun fitTransformRoundTrip() {
        val f = FitTransform.of(1280, 720, 1080f, 1920f)
        val v = f.toView(Box(0f, 0f, 1280f, 720f))
        assertEquals(0f, v.x0, 0.01f)
        assertEquals(1080f, v.x1, 0.01f)
        assertEquals(640f, f.toImageX(540f), 0.01f)

        // portrait frame shown cropped in a wide box: the middle band is visible
        val c = FitTransform.of(1080, 1920, 1000f, 600f, fill = true)
        assertEquals(1000f / 1080f, c.scale, 0.0001f)
        assertEquals(960f, c.toImageY(300f), 0.5f)
    }
}

class YoloDecodeTest {
    @Test fun classicLayoutNormalised() {
        // 2 anchors, 4 + 3 classes, channel-major
        val anchors = 2
        val out = FloatArray(7 * anchors)
        fun set(ch: Int, a: Int, v: Float) { out[ch * anchors + a] = v }
        set(0, 0, 0.5f); set(1, 0, 0.5f); set(2, 0, 0.25f); set(3, 0, 0.125f); set(4 + 2, 0, 0.8f)
        set(0, 1, 0.1f); set(1, 1, 0.1f); set(2, 1, 0.1f); set(3, 1, 0.1f); set(4 + 0, 1, 0.9f)
        val d = YoloDecode.decode(out, intArrayOf(1, 7, anchors), 640, 0.3f, allowedClasses = setOf(2))
        assertEquals(1, d.size)
        assertEquals(2, d[0].cls)
        assertEquals(240f, d[0].box.x0, 0.01f)
        assertEquals(400f, d[0].box.x1, 0.01f)
    }

    @Test fun endToEndLayout() {
        val out = floatArrayOf(10f, 20f, 110f, 220f, 0.9f, 2f, 0f, 0f, 1f, 1f, 0.1f, 2f)
        val d = YoloDecode.decode(out, intArrayOf(1, 2, 6), 640, 0.3f)
        assertEquals(1, d.size)
        assertEquals(Box(10f, 20f, 110f, 220f), d[0].box)
    }

    @Test fun nmsRemovesDuplicates() {
        val a = Detection(Box(0f, 0f, 100f, 100f), 2, 0.9f)
        val b = Detection(Box(5f, 5f, 105f, 105f), 7, 0.8f)
        val c = Detection(Box(300f, 0f, 400f, 100f), 2, 0.7f)
        assertEquals(listOf(a, c), YoloDecode.nms(listOf(b, c, a), 0.5f))
    }

    @Test fun letterboxMapsBack() {
        val lb = Letterbox.of(1280, 720, 640)
        val b = lb.toImage(Box(0f, lb.padY, 640f, 640f - lb.padY))
        assertEquals(1280f, b.x1, 0.1f)
        assertEquals(720f, b.y1, 0.1f)
    }
}

class ImageMathTest {
    @Test fun sharpImageScoresHigherThanFlat() {
        val w = 32
        val flat = IntArray(w * w) { 128 }
        val checker = IntArray(w * w) { i -> if (((i % w) / 2 + (i / w) / 2) % 2 == 0) 0 else 255 }
        assertEquals(0f, ImageMath.sharpness(flat, w, w), 0.001f)
        assertTrue(ImageMath.sharpness(checker, w, w) > 1000f)
    }

    @Test fun letterColumnsSkipsBars() {
        // 40x20 mask: bar at x=2..3, letter blob at x=15..24, bar at x=36..37
        val w = 40
        val h = 20
        val mask = BooleanArray(w * h)
        for (y in 0 until h) {
            mask[y * w + 2] = true; mask[y * w + 3] = true
            mask[y * w + 36] = true; mask[y * w + 37] = true
        }
        for (y in 6 until 16) for (x in 15..24) if ((x + y) % 3 != 0) mask[y * w + x] = true
        assertEquals(15..24, ImageMath.letterColumns(mask, w, h))
    }

    @Test fun glyphCorrelation() {
        val w = 10
        val mask = BooleanArray(w * w) { (it % w) in 3..6 }
        val g = ImageMath.normalizedGlyph(mask, w, w)!!
        assertEquals(1f, ImageMath.correlation(g, g), 0.0001f)
    }
}

class PlateAssemblerTest {
    private fun w(t: String, x0: Float, x1: Float, conf: Float = 0.9f) = OcrWord(t, Box(x0, 0f, x1, 40f), conf)

    @Test fun moroccanFromDigitGroupsAndLetterReader() {
        val asm = PlateAssembler(letterReader = { gap ->
            assertTrue(gap.x0 >= 200f && gap.x1 <= 280f)
            'ب' to 0.9f
        })
        val r = asm.assemble(listOf(listOf(w("12345", 0f, 200f), w("|", 210f, 214f), w("6", 280f, 310f))))
        assertEquals("12345 | ب | 6", r.first().plate.text)
    }

    @Test fun moroccanWithoutLetterReaderUsesUnknownLetter() {
        val r = PlateAssembler().assemble(listOf(listOf(w("12345", 0f, 200f), w("26", 260f, 310f))))
        assertEquals("12345 | ؟ | 26", r.first().plate.text)
    }

    @Test fun loneBarIsNotADigitGroup() {
        assertEquals(false, PlateAssembler.isDigitGroup(OcrWord("1", Box(0f, 0f, 4f, 40f), 0.9f)))
        assertEquals(true, PlateAssembler.isDigitGroup(OcrWord("1", Box(0f, 0f, 20f, 40f), 0.9f)))
    }

    @Test fun internationalLine() {
        val r = PlateAssembler().assemble(listOf(listOf(w("KDA", 0f, 90f), w("482X", 100f, 200f))))
        assertEquals("KDA482X", r.first().plate.text)
    }
}

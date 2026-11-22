package ma.adan.anpr.ui

/** Arabic names for what the models return (they answer in English). */
object Labels {
    private val classes = mapOf(
        "car" to "سيارة", "truck" to "شاحنة", "bus" to "حافلة", "motorcycle" to "دراجة نارية",
    )
    private val bodies = mapOf(
        "sedan" to "سيدان", "hatchback" to "هاتشباك", "SUV" to "رباعية الدفع (SUV)", "pickup truck" to "بيكاب",
        "van" to "فان", "minivan" to "ميني فان", "station wagon" to "ستيشن واغن", "coupe" to "كوبيه",
    )
    private val colors = mapOf(
        "white" to "أبيض", "black" to "أسود", "silver" to "فضي", "grey" to "رمادي", "gray" to "رمادي",
        "red" to "أحمر", "blue" to "أزرق", "green" to "أخضر", "yellow" to "أصفر", "orange" to "برتقالي",
        "brown" to "بني", "beige" to "بيج",
    )

    fun vehicleClass(c: String) = classes[c] ?: c
    fun body(b: String?) = b?.let { bodies[it] ?: it }
    fun color(c: String?) = c?.let { colors[it] ?: it }
    /** Colour shown next to the colour name. */
    fun swatch(c: String): androidx.compose.ui.graphics.Color = androidx.compose.ui.graphics.Color(
        when (c) {
            "white" -> 0xFFF5F5F5; "black" -> 0xFF111111; "silver" -> 0xFFC0C0C0; "grey", "gray" -> 0xFF808080
            "red" -> 0xFFD32F2F; "blue" -> 0xFF1E63D6; "green" -> 0xFF2E7D32; "yellow" -> 0xFFFBC02D
            "orange" -> 0xFFF57C00; "brown" -> 0xFF6D4C41; "beige" -> 0xFFD8C8A8; else -> 0xFF607D8B
        }
    )

    fun percent(p: Float) = "${(p * 100).toInt()}%"
}

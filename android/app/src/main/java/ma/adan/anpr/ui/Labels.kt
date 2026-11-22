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
    fun percent(p: Float) = "${(p * 100).toInt()}%"
}

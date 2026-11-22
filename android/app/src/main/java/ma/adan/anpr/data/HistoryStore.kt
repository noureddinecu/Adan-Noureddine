package ma.adan.anpr.data

import android.content.Context
import android.graphics.Bitmap
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/** A saved vehicle, stored as JSON + JPEG files inside the app's private storage. */
data class SavedVehicle(
    val id: Long,
    val timeMs: Long,
    val plate: String?,
    val plateFormat: String?,
    val plateConfidence: Float,
    val vehicleClass: String,
    val bodyType: String?,
    val makeModel: String?,
    val makeConfidence: Float,
    val color: String?,
    val vehiclePath: String?,
    val platePath: String?,
)

class HistoryStore(context: Context) {
    private val dir = File(context.filesDir, "history").apply { mkdirs() }
    private val index = File(dir, "index.json")

    @Synchronized
    fun list(): List<SavedVehicle> {
        if (!index.exists()) return emptyList()
        val arr = runCatching { JSONArray(index.readText()) }.getOrElse { JSONArray() }
        return (0 until arr.length()).map { fromJson(arr.getJSONObject(it)) }.sortedByDescending { it.timeMs }
    }

    @Synchronized
    fun save(v: SavedVehicle, vehicle: Bitmap?, plate: Bitmap?): SavedVehicle {
        val saved = v.copy(
            vehiclePath = vehicle?.let { write(it, "${v.id}_vehicle.jpg") },
            platePath = plate?.let { write(it, "${v.id}_plate.jpg") },
        )
        val all = list().filter { it.id != v.id } + saved
        index.writeText(JSONArray(all.map(::toJson)).toString())
        return saved
    }

    /** Changes the text fields of a saved vehicle, keeping its pictures. */
    @Synchronized
    fun update(v: SavedVehicle) {
        val all = list().map { if (it.id == v.id) v else it }
        index.writeText(JSONArray(all.map(::toJson)).toString())
    }

    @Synchronized
    fun delete(id: Long) {
        val all = list()
        all.firstOrNull { it.id == id }?.let { v ->
            v.vehiclePath?.let { File(it).delete() }
            v.platePath?.let { File(it).delete() }
        }
        index.writeText(JSONArray(all.filter { it.id != id }.map(::toJson)).toString())
    }

    private fun write(bmp: Bitmap, name: String): String {
        val f = File(dir, name)
        f.outputStream().use { bmp.compress(Bitmap.CompressFormat.JPEG, 90, it) }
        return f.absolutePath
    }

    private fun toJson(v: SavedVehicle) = JSONObject().apply {
        put("id", v.id); put("time", v.timeMs)
        put("plate", v.plate ?: JSONObject.NULL); put("format", v.plateFormat ?: JSONObject.NULL)
        put("plateConf", v.plateConfidence.toDouble()); put("class", v.vehicleClass)
        put("body", v.bodyType ?: JSONObject.NULL); put("make", v.makeModel ?: JSONObject.NULL)
        put("makeConf", v.makeConfidence.toDouble()); put("color", v.color ?: JSONObject.NULL)
        put("vehiclePath", v.vehiclePath ?: JSONObject.NULL); put("platePath", v.platePath ?: JSONObject.NULL)
    }

    private fun JSONObject.str(k: String) = if (isNull(k)) null else optString(k)

    private fun fromJson(o: JSONObject) = SavedVehicle(
        id = o.getLong("id"), timeMs = o.getLong("time"), plate = o.str("plate"), plateFormat = o.str("format"),
        plateConfidence = o.optDouble("plateConf", 0.0).toFloat(), vehicleClass = o.optString("class", "car"),
        bodyType = o.str("body"), makeModel = o.str("make"), makeConfidence = o.optDouble("makeConf", 0.0).toFloat(),
        color = o.str("color"), vehiclePath = o.str("vehiclePath"), platePath = o.str("platePath"),
    )
}

package ma.adan.anpr.ui

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.filled.Bolt
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.DirectionsCar
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Palette
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.filled.Sell
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material.icons.filled.VerifiedUser
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import ma.adan.anpr.core.FitTransform
import ma.adan.anpr.data.SavedVehicle
import ma.adan.anpr.scan.ScannerEngine
import ma.adan.anpr.scan.ScannerState
import ma.adan.anpr.scan.TrackBox
import ma.adan.anpr.scan.VehicleResult
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Dashboard colours (dark navy, green accents). */
object Dash {
    val bg = Color(0xFF070D1A)
    val card = Color(0xFF0E1729)
    val cardBorder = Color(0xFF1C3A6E)
    val rowLine = Color(0xFF16233D)
    val header = Color(0xFF13213B)
    val green = Color(0xFF22C55E)
    val greenSoft = Color(0x3322C55E)
    val blue = Color(0xFF3B82F6)
    val orange = Color(0xFFF59E0B)
    val red = Color(0xFFEF4444)
    val text = Color(0xFFE5ECF6)
    val muted = Color(0xFF8FA3BF)
    val link = Color(0xFF60A5FA)
}

/** What the information card shows: the live result, or a saved detection. */
private data class Info(
    val plate: String?,
    val status: VehicleResult.Status,
    val confidence: Float,
    val vehicleClass: String,
    val bodyType: String?,
    val makeModel: String?,
    val makeConf: Float,
    val color: String?,
    val timeMs: Long,
    val plateImage: Bitmap?,
    val vehicleImage: Bitmap?,
    val framesRead: Int = 0,
    val live: Boolean,
)

private fun VehicleResult.toInfo() = Info(
    plate?.text, status, plateConfidence, vehicleClass, bodyType?.label, makeModel?.label,
    makeModel?.conf ?: 0f, color?.label, timeMs, plateImage, vehicleImage, framesRead, live = true,
)

private fun SavedVehicle.toInfo(plateImage: Bitmap?, vehicleImage: Bitmap?) = Info(
    plate, if (plate != null) VehicleResult.Status.DONE else VehicleResult.Status.NOT_FOUND, plateConfidence,
    vehicleClass, bodyType, makeModel, makeConfidence, color, timeMs, plateImage, vehicleImage, live = false,
)

private val timeFmt = SimpleDateFormat("HH:mm:ss", Locale.US)

@Composable
fun ScannerScreen(
    engine: ScannerEngine,
    state: ScannerState,
    saved: List<SavedVehicle>,
    onEditPlate: (savedId: Long?, text: String) -> Unit,
    onOpenHistory: () -> Unit,
) {
    var fastShutter by rememberSaveable { mutableStateOf(false) }
    var fastSupported by remember { mutableStateOf(false) }
    var editing by remember { mutableStateOf(false) }
    var pinnedId by remember { mutableStateOf<Long?>(null) }

    // Live result first; otherwise the detection tapped in the table, or the latest one.
    val shownSaved = saved.firstOrNull { it.id == pinnedId } ?: saved.firstOrNull()
    val savedImages = remember(shownSaved?.id, shownSaved?.platePath) {
        shownSaved?.platePath?.let(BitmapFactory::decodeFile) to
            shownSaved?.vehiclePath?.let { BitmapFactory.decodeFile(it, BitmapFactory.Options().apply { inSampleSize = 2 }) }
    }
    val info = state.result?.toInfo() ?: shownSaved?.toInfo(savedImages.first, savedImages.second)

    BoxWithConstraints(Modifier.fillMaxSize().background(Dash.bg).safeDrawingPadding()) {
        val wide = maxWidth > maxHeight && maxWidth > 600.dp

        val camera: @Composable (Modifier) -> Unit = { m ->
            CameraCard(engine, state, fastShutter, { fastSupported = it }, fastSupported, { fastShutter = !fastShutter }, m)
        }
        val details: @Composable () -> Unit = {
            PlateZoom(info)
            Spacer(Modifier.height(10.dp))
            InfoCard(info, state, onEdit = { editing = true })
            Spacer(Modifier.height(10.dp))
            RecentCard(saved, onOpenHistory) { pinnedId = it; engine.clearSelection() }
            Spacer(Modifier.height(10.dp))
            StatsRow(saved)
        }

        if (wide) {
            Row(Modifier.fillMaxSize().padding(8.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                camera(Modifier.weight(1.2f).fillMaxHeight())
                Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) { details() }
            }
        } else {
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(10.dp)) {
                camera(Modifier.fillMaxWidth().aspectRatio(4f / 3f))
                Spacer(Modifier.height(10.dp))
                details()
            }
        }
    }

    if (editing) {
        val current = state.result?.plate?.text ?: shownSaved?.plate.orEmpty()
        EditPlateDialog(current, onDismiss = { editing = false }) { onEditPlate(shownSaved?.id, it); editing = false }
    }
}

// --------------------------------------------------------------------------- camera

@Composable
private fun CameraCard(
    engine: ScannerEngine,
    state: ScannerState,
    fastShutter: Boolean,
    onFastSupported: (Boolean) -> Unit,
    fastSupported: Boolean,
    onToggleFast: () -> Unit,
    modifier: Modifier,
) {
    DashCard(modifier) {
        Column(Modifier.fillMaxSize()) {
            // Header: "Live monitoring ... ONLINE"
            Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Dot(if (state.frozen) Dash.orange else Dash.green)
                Spacer(Modifier.width(8.dp))
                Text("المراقبة المباشرة", color = Dash.text, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.weight(1f))
                Pill(
                    when {
                        state.error != null -> "خطأ"
                        !state.modelsReady -> "كيتحمّل…"
                        state.frozen -> "مجمّد"
                        else -> "ONLINE"
                    },
                    if (state.error != null) Dash.red else if (state.frozen || !state.modelsReady) Dash.orange else Dash.green,
                )
            }

            Box(Modifier.fillMaxWidth().weight(1f).clipToBounds().background(Color.Black)) {
                val frozenFrame = state.history.getOrNull(state.historyIndex)
                if (state.frozen && frozenFrame != null) {
                    Image(frozenFrame.image.asImageBitmap(), null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                } else if (!state.frozen) {
                    CameraView(engine, fastShutter, onFastSupported, Modifier.fillMaxSize(), fill = true)
                }

                val boxes = if (state.frozen) frozenFrame?.boxes.orEmpty() else state.boxes
                val fw = if (state.frozen) frozenFrame?.width ?: 0 else state.frameWidth
                val fh = if (state.frozen) frozenFrame?.height ?: 0 else state.frameHeight
                BoxWithConstraints(Modifier.fillMaxSize()) {
                    val fit = FitTransform.of(fw, fh, constraints.maxWidth.toFloat(), constraints.maxHeight.toFloat(), fill = true)
                    Overlay(
                        boxes, state.selectedId, fit,
                        Modifier.fillMaxSize().pointerInput(fit, state.frozen, state.historyIndex) {
                            detectTapGestures { o -> engine.tap(fit.toImageX(o.x), fit.toImageY(o.y)) }
                        },
                    )
                }

                // hint / errors
                val hint = when {
                    state.error == "MISSING_MODEL" -> "الموديل ديال الكشف ناقص (vehicles.onnx)"
                    state.error != null -> "خطأ: ${state.error}"
                    state.frozen -> "رجّع اللور بالشريط، ومن بعد ضغط على الطوموبيل"
                    state.boxes.isNotEmpty() && state.selectedId == null -> "ضغط على طوموبيل باش تقراها"
                    else -> null
                }
                hint?.let {
                    Text(
                        it, color = Color.White, fontSize = 12.sp,
                        modifier = Modifier.align(Alignment.TopCenter).padding(6.dp)
                            .background(Color(0xAA000000), RoundedCornerShape(10.dp)).padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                }

                // controls
                Row(Modifier.align(Alignment.BottomStart).padding(8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    RoundButton(if (state.frozen) Icons.Filled.PlayArrow else Icons.Filled.Pause, if (state.frozen) "تشغيل" else "تجميد") {
                        engine.setFrozen(!state.frozen)
                    }
                    if (fastSupported && !state.frozen) {
                        RoundButton(Icons.Filled.Bolt, "غالق سريع", active = fastShutter, onClick = onToggleFast)
                    }
                }
                if (!state.frozen && state.modelsReady) {
                    Text(
                        "${state.boxes.size} • ${state.fps.toInt()} fps", color = Color.White, fontSize = 11.sp,
                        modifier = Modifier.align(Alignment.BottomEnd).padding(8.dp)
                            .background(Color(0x88000000), RoundedCornerShape(8.dp)).padding(horizontal = 6.dp, vertical = 2.dp),
                    )
                }
            }

            if (state.frozen && state.history.size > 1) {
                Slider(
                    value = state.historyIndex.toFloat(),
                    onValueChange = { engine.showHistoryFrame(it.toInt()) },
                    valueRange = 0f..(state.history.size - 1).toFloat(),
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp),
                )
            }
        }
    }
}

@Composable
private fun Overlay(boxes: List<TrackBox>, selectedId: Int?, fit: FitTransform, modifier: Modifier) {
    val labelPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize = 30f; typeface = Typeface.DEFAULT_BOLD; color = android.graphics.Color.WHITE }
    }
    val bgPaint = remember { Paint() }
    Canvas(modifier) {
        for (t in boxes) {
            val b = fit.toView(t.box)
            val selected = t.id == selectedId
            drawRect(
                if (selected) Dash.green else Color.White.copy(alpha = 0.7f),
                topLeft = Offset(b.x0, b.y0), size = Size(b.width, b.height),
                style = Stroke(width = if (selected) 7f else 2.5f),
            )
            if (selected) {
                val label = Labels.vehicleClass(t.cls)
                val tw = labelPaint.measureText(label)
                bgPaint.color = android.graphics.Color.rgb(34, 197, 94)
                drawContext.canvas.nativeCanvas.apply {
                    drawRect(b.x0, b.y0 - 40f, b.x0 + tw + 18f, b.y0, bgPaint)
                    drawText(label, b.x0 + 9f, b.y0 - 10f, labelPaint)
                }
            }
        }
    }
}

// --------------------------------------------------------------------------- plate zoom

@Composable
private fun PlateZoom(info: Info?) {
    val img = info?.plateImage ?: info?.vehicleImage
    Box(
        Modifier.fillMaxWidth().height(120.dp)
            .border(BorderStroke(2.dp, if (info?.plate != null) Dash.green else Dash.cardBorder), RoundedCornerShape(12.dp))
            .background(Color(0xFF0B1220), RoundedCornerShape(12.dp))
            .padding(6.dp),
        contentAlignment = Alignment.Center,
    ) {
        if (img != null) {
            Image(img.asImageBitmap(), "البلاكة", contentScale = ContentScale.Fit, modifier = Modifier.fillMaxSize())
        } else {
            Text("صورة البلاكة غادي تبان هنا", color = Dash.muted, fontSize = 14.sp)
        }
    }
}

// --------------------------------------------------------------------------- information

@Composable
private fun InfoCard(info: Info?, state: ScannerState, onEdit: () -> Unit) {
    DashCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(vertical = 4.dp)) {
            InfoRow(Icons.Filled.DirectionsCar, Dash.blue, "رقم اللوحة") {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Ltr {
                        Text(
                            info?.plate ?: "—", color = Dash.text, fontSize = 22.sp, fontWeight = FontWeight.Bold,
                            maxLines = 1, overflow = TextOverflow.Ellipsis,
                        )
                    }
                    if (info != null && info.status != VehicleResult.Status.READING) {
                        IconButton(onClick = onEdit, modifier = Modifier.size(32.dp)) {
                            Icon(Icons.Filled.Edit, "تعديل", tint = Dash.muted, modifier = Modifier.size(18.dp))
                        }
                    }
                }
            }
            InfoRow(Icons.Filled.CheckCircle, Dash.green, "حالة الكشف") {
                when (info?.status) {
                    VehicleResult.Status.READING -> Row(verticalAlignment = Alignment.CenterVertically) {
                        CircularProgressIndicator(Modifier.size(14.dp), strokeWidth = 2.dp, color = Dash.blue)
                        Spacer(Modifier.width(6.dp))
                        Pill("كيقرا… (${info.framesRead})", Dash.blue)
                    }
                    VehicleResult.Status.DONE -> Pill("تمّ التعرف", Dash.green)
                    VehicleResult.Status.NOT_FOUND -> Pill("ماتقراتش", Dash.orange)
                    null -> Text("—", color = Dash.muted)
                }
            }
            InfoRow(Icons.Filled.VerifiedUser, Dash.green, "الثقة") {
                Value(if (info?.plate != null) Labels.percent(info.confidence) else "—")
            }
            InfoRow(Icons.Filled.DirectionsCar, Dash.blue, "نوع السيارة") {
                Value(info?.let { listOfNotNull(Labels.body(it.bodyType), Labels.vehicleClass(it.vehicleClass)).distinct().first() } ?: "—")
            }
            InfoRow(Icons.Filled.Sell, Dash.blue, "الماركة والموديل") {
                Value(info?.makeModel?.let { "$it (${Labels.percent(info.makeConf)})" } ?: if (info != null) "غير معروف" else "—")
            }
            InfoRow(Icons.Filled.Palette, Dash.blue, "اللون") {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    info?.color?.let {
                        Box(Modifier.size(16.dp).background(Labels.swatch(it), CircleShape).border(1.dp, Dash.muted, CircleShape))
                        Spacer(Modifier.width(8.dp))
                    }
                    Value(Labels.color(info?.color) ?: "—")
                }
            }
            InfoRow(Icons.Filled.Videocam, Dash.blue, "حالة الكاميرا") {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    val (label, c) = when {
                        state.error != null -> "متوقفة" to Dash.red
                        state.frozen -> "مجمّدة" to Dash.orange
                        else -> "ONLINE" to Dash.green
                    }
                    Dot(c)
                    Spacer(Modifier.width(6.dp))
                    Text(label, color = c, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                }
            }
            InfoRow(Icons.Filled.Schedule, Dash.blue, "وقت الكشف", last = true) {
                Value(info?.let { timeFmt.format(Date(it.timeMs)) } ?: "—")
            }
        }
    }
}

@Composable
private fun InfoRow(icon: ImageVector, tint: Color, label: String, last: Boolean = false, value: @Composable () -> Unit) {
    Column {
        Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 9.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, null, tint = tint, modifier = Modifier.size(24.dp))
            Spacer(Modifier.width(12.dp))
            Text(label, color = Dash.muted, fontSize = 15.sp, modifier = Modifier.weight(0.9f))
            Box(Modifier.weight(1.2f), contentAlignment = Alignment.CenterStart) { value() }
        }
        if (!last) Box(Modifier.fillMaxWidth().height(1.dp).background(Dash.rowLine))
    }
}

@Composable
private fun Value(text: String) = Text(text, color = Dash.text, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)

// --------------------------------------------------------------------------- recent detections

@Composable
private fun RecentCard(saved: List<SavedVehicle>, onOpenHistory: () -> Unit, onPick: (Long) -> Unit) {
    DashCard(Modifier.fillMaxWidth()) {
        Column {
            Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Filled.History, null, tint = Dash.text, modifier = Modifier.size(20.dp))
                Spacer(Modifier.width(8.dp))
                Text("آخر الكشوفات", color = Dash.text, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.weight(1f))
                Row(Modifier.clickable(onClick = onOpenHistory), verticalAlignment = Alignment.CenterVertically) {
                    Text("عرض الكل", color = Dash.link, fontSize = 13.sp)
                    Icon(Icons.AutoMirrored.Filled.ArrowForward, null, tint = Dash.link, modifier = Modifier.size(16.dp))
                }
            }
            Row(Modifier.fillMaxWidth().background(Dash.header).padding(horizontal = 14.dp, vertical = 8.dp)) {
                TableCell("رقم اللوحة", 1.4f, header = true)
                TableCell("النوع", 1f, header = true)
                TableCell("الوقت", 1f, header = true)
                TableCell("الحالة", 1f, header = true)
            }
            if (saved.isEmpty()) {
                Text(
                    "مازال ماكاين حتى كشف", color = Dash.muted, fontSize = 13.sp,
                    modifier = Modifier.padding(14.dp),
                )
            }
            for (v in saved.take(5)) {
                Row(
                    Modifier.fillMaxWidth().clickable { onPick(v.id) }.padding(horizontal = 14.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(Modifier.weight(1.4f)) { Ltr { Text(v.plate ?: "—", color = Dash.text, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1) } }
                    TableCell(Labels.body(v.bodyType) ?: Labels.vehicleClass(v.vehicleClass), 1f)
                    TableCell(timeFmt.format(Date(v.timeMs)), 1f)
                    Box(Modifier.weight(1f)) {
                        if (v.plate != null) Pill("مقروءة", Dash.green, small = true) else Pill("لا", Dash.orange, small = true)
                    }
                }
            }
            Spacer(Modifier.height(4.dp))
        }
    }
}

@Composable
private fun androidx.compose.foundation.layout.RowScope.TableCell(text: String, weight: Float, header: Boolean = false) {
    Text(
        text, color = if (header) Dash.muted else Dash.text, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis,
        modifier = Modifier.weight(weight),
    )
}

// --------------------------------------------------------------------------- stats

@Composable
private fun StatsRow(saved: List<SavedVehicle>) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        StatTile(Icons.Filled.DirectionsCar, Dash.blue, saved.size.toString(), "مجموع السيارات", Modifier.weight(1f))
        StatTile(Icons.Filled.CheckCircle, Dash.green, saved.count { it.plate != null }.toString(), "قراءات ناجحة", Modifier.weight(1f))
    }
}

@Composable
private fun StatTile(icon: ImageVector, tint: Color, value: String, label: String, modifier: Modifier) {
    DashCard(modifier) {
        Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, null, tint = tint, modifier = Modifier.size(36.dp))
            Spacer(Modifier.width(12.dp))
            Column {
                Text(value, color = Dash.text, fontSize = 26.sp, fontWeight = FontWeight.Bold)
                Text(label, color = Dash.muted, fontSize = 12.sp)
            }
        }
    }
}

// --------------------------------------------------------------------------- small pieces

@Composable
private fun DashCard(modifier: Modifier, content: @Composable () -> Unit) {
    Box(
        modifier
            .background(Dash.card, RoundedCornerShape(14.dp))
            .border(BorderStroke(1.dp, Dash.cardBorder), RoundedCornerShape(14.dp)),
    ) { content() }
}

@Composable
private fun Pill(text: String, color: Color, small: Boolean = false) {
    Row(
        Modifier.background(color.copy(alpha = 0.18f), RoundedCornerShape(50))
            .border(1.dp, color, RoundedCornerShape(50))
            .padding(horizontal = if (small) 8.dp else 10.dp, vertical = if (small) 2.dp else 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Dot(color, if (small) 6.dp else 8.dp)
        Spacer(Modifier.width(5.dp))
        Text(text, color = color, fontSize = if (small) 11.sp else 13.sp, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun Dot(color: Color, size: androidx.compose.ui.unit.Dp = 10.dp) =
    Box(Modifier.size(size).background(color, CircleShape))

@Composable
private fun RoundButton(icon: ImageVector, desc: String, active: Boolean = false, onClick: () -> Unit) {
    Box(
        Modifier.size(42.dp)
            .background(if (active) Color(0xFFFFC107) else Color(0xAA0E1729), CircleShape)
            .border(1.dp, Dash.cardBorder, CircleShape)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { Icon(icon, desc, tint = if (active) Color.Black else Color.White) }
}

@Composable
private fun Ltr(content: @Composable () -> Unit) =
    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr, content = content)

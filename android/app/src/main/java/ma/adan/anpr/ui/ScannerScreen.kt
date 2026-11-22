package ma.adan.anpr.ui

import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bolt
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.FilledTonalIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import android.content.res.Configuration
import ma.adan.anpr.core.FitTransform
import ma.adan.anpr.scan.ScannerEngine
import ma.adan.anpr.scan.ScannerState
import ma.adan.anpr.scan.TrackBox

@Composable
fun ScannerScreen(
    engine: ScannerEngine,
    state: ScannerState,
    onSave: () -> Unit,
    onOpenHistory: () -> Unit,
) {
    var fastShutter by rememberSaveable { mutableStateOf(false) }
    var fastSupported by remember { mutableStateOf(false) }
    var editing by remember { mutableStateOf(false) }
    val landscape = LocalConfiguration.current.orientation == Configuration.ORIENTATION_LANDSCAPE

    Box(Modifier.fillMaxSize().background(Color.Black)) {
        // 1. Camera, or the frozen frame
        val frozenFrame = state.history.getOrNull(state.historyIndex)
        if (state.frozen && frozenFrame != null) {
            Image(
                bitmap = frozenFrame.image.asImageBitmap(), contentDescription = null,
                contentScale = ContentScale.Fit, modifier = Modifier.fillMaxSize(),
            )
        }
        if (!state.frozen) {
            CameraView(engine, fastShutter, { fastSupported = it }, Modifier.fillMaxSize())
        }

        // 2. Vehicle boxes + tap to select
        val boxes = if (state.frozen) frozenFrame?.boxes.orEmpty() else state.boxes
        val fw = if (state.frozen) frozenFrame?.width ?: 0 else state.frameWidth
        val fh = if (state.frozen) frozenFrame?.height ?: 0 else state.frameHeight
        BoxWithConstraints(Modifier.fillMaxSize()) {
            val vw = constraints.maxWidth.toFloat()
            val vh = constraints.maxHeight.toFloat()
            val fit = FitTransform.of(fw, fh, vw, vh)
            Overlay(
                boxes, state.selectedId, fit,
                Modifier.fillMaxSize().pointerInput(fit, state.frozen, state.historyIndex) {
                    detectTapGestures { o -> engine.tap(fit.toImageX(o.x), fit.toImageY(o.y)) }
                },
            )
        }

        // 3. Status bar
        Column(Modifier.align(Alignment.TopCenter).safeDrawingPadding().padding(8.dp)) {
            StatusChip(state)
        }

        // 4. Controls
        val controls: @Composable () -> Unit = {
            FilledTonalIconButton(onClick = onOpenHistory) { Icon(Icons.Filled.History, "السجل") }
            FilledTonalIconButton(
                onClick = { engine.setFrozen(!state.frozen) }, modifier = Modifier.size(64.dp),
            ) {
                Icon(if (state.frozen) Icons.Filled.PlayArrow else Icons.Filled.Pause, if (state.frozen) "تشغيل" else "تجميد")
            }
            FilledTonalIconButton(
                onClick = { fastShutter = !fastShutter }, enabled = fastSupported,
                colors = if (fastShutter) IconButtonDefaults.filledTonalIconButtonColors(containerColor = Color(0xFFFFC107)) else
                    IconButtonDefaults.filledTonalIconButtonColors(),
            ) { Icon(Icons.Filled.Bolt, "غالق سريع") }
        }

        Column(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth().safeDrawingPadding().padding(8.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            state.result?.let { r ->
                ResultPanel(
                    r, onEdit = { editing = true }, onSave = onSave, onClose = engine::clearSelection,
                    modifier = if (landscape) Modifier.width(460.dp) else Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.size(8.dp))
            }
            if (state.frozen && state.history.size > 1) {
                Text("رجع للور باش تلقى الطوموبيل اللي فاتت، ومن بعد ضغط عليها", color = Color.White, fontSize = 13.sp)
                Slider(
                    value = state.historyIndex.toFloat(),
                    onValueChange = { engine.showHistoryFrame(it.toInt()) },
                    valueRange = 0f..(state.history.size - 1).toFloat(),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(24.dp), verticalAlignment = Alignment.CenterVertically) {
                controls()
            }
        }
    }

    if (editing) {
        val current = state.result?.plate?.text.orEmpty()
        EditPlateDialog(current, onDismiss = { editing = false }) { engine.updatePlate(it); editing = false }
    }
}

@Composable
private fun StatusChip(state: ScannerState) {
    val text = when {
        state.error == "MISSING_MODEL" -> "الموديل ديال الكشف ناقص (vehicles.onnx). شوف README."
        state.error != null -> "خطأ: ${state.error}"
        !state.modelsReady -> "كيتحمّل…"
        state.frozen -> "مجمّد: ضغط على طوموبيل"
        state.boxes.isEmpty() -> "ماكاين حتى طوموبيل • ${state.fps.toInt()} fps"
        state.selectedId == null -> "${state.boxes.size} طوموبيل • ضغط على وحدة • ${state.fps.toInt()} fps"
        else -> "${state.boxes.size} طوموبيل • ${state.fps.toInt()} fps"
    }
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(
            text, color = Color.White, fontSize = 14.sp,
            modifier = Modifier.background(Color(0x99000000), RoundedCornerShape(12.dp)).padding(horizontal = 12.dp, vertical = 6.dp),
        )
        if (state.modelsReady && (!state.hasPlateModel || !state.hasClip)) {
            val missing = listOfNotNull(
                "plates.onnx".takeIf { !state.hasPlateModel }, "clip_image.onnx".takeIf { !state.hasClip },
            ).joinToString("، ")
            Text(
                "وضع محدود (ناقص: $missing)", color = Color(0xFFFFE082), fontSize = 12.sp,
                modifier = Modifier.padding(top = 4.dp).background(Color(0x99000000), RoundedCornerShape(8.dp)).padding(horizontal = 8.dp, vertical = 2.dp),
            )
        }
    }
}

@Composable
private fun Overlay(boxes: List<TrackBox>, selectedId: Int?, fit: FitTransform, modifier: Modifier) {
    val labelPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize = 36f; typeface = Typeface.DEFAULT_BOLD; color = android.graphics.Color.WHITE }
    }
    val bgPaint = remember { Paint() }
    Canvas(modifier) {
        for (t in boxes) {
            val b = fit.toView(t.box)
            val selected = t.id == selectedId
            val color = if (selected) Color(0xFF00E676) else Color.White.copy(alpha = 0.85f)
            drawRect(
                color, topLeft = Offset(b.x0, b.y0), size = Size(b.width, b.height),
                style = Stroke(width = if (selected) 8f else 3f),
            )
            val label = Labels.vehicleClass(t.cls)
            val tw = labelPaint.measureText(label)
            bgPaint.color = if (selected) android.graphics.Color.rgb(0, 160, 80) else android.graphics.Color.argb(160, 0, 0, 0)
            drawContext.canvas.nativeCanvas.apply {
                drawRect(b.x0, b.y0 - 46f, b.x0 + tw + 20f, b.y0, bgPaint)
                drawText(label, b.x0 + 10f, b.y0 - 12f, labelPaint)
            }
        }
    }
}

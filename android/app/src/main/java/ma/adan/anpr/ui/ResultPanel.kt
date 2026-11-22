package ma.adan.anpr.ui

import android.graphics.Bitmap
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Save
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import ma.adan.anpr.scan.VehicleResult

@Composable
fun ResultPanel(
    r: VehicleResult,
    onEdit: () -> Unit,
    onSave: () -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Card(
        modifier = modifier,
        colors = CardDefaults.cardColors(containerColor = Color(0xF20F1B2D), contentColor = Color.White),
        shape = RoundedCornerShape(16.dp),
    ) {
        Column(Modifier.padding(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                val (label, color) = when (r.status) {
                    VehicleResult.Status.READING -> "كيقرا… (${r.framesRead} صورة)" to Color(0xFF64B5F6)
                    VehicleResult.Status.DONE -> "تمّت القراءة" to Color(0xFF00E676)
                    VehicleResult.Status.NOT_FOUND -> "ماتقراتش البلاكة" to Color(0xFFFF8A65)
                }
                if (r.status == VehicleResult.Status.READING) {
                    CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp, color = color)
                    Spacer(Modifier.width(8.dp))
                }
                Text(label, color = color, fontWeight = FontWeight.Bold)
                Spacer(Modifier.weight(1f))
                IconButton(onClick = onClose) { Icon(Icons.Filled.Close, "إغلاق") }
            }

            Row(verticalAlignment = Alignment.CenterVertically) {
                PlateBadge(r.plate?.text ?: "— — —", Modifier.weight(1f))
                IconButton(onClick = onEdit, enabled = r.status != VehicleResult.Status.READING) {
                    Icon(Icons.Filled.Edit, "تعديل")
                }
            }
            if (r.plate?.letterUnknown == true) {
                Text("الحرف ماتعرفش مزيان، صححو بيدك إلا بغيتي", color = Color(0xFFFFE082), fontSize = 12.sp)
            }

            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Field("النوع", Labels.vehicleClass(r.vehicleClass))
                    r.bodyType?.label?.let { Field("الشكل", Labels.body(it)!!) }
                    Field(
                        "الماركة والموديل",
                        r.makeModel?.label?.let { "$it (${Labels.percent(r.makeModel.conf)})" } ?: "غير معروف",
                    )
                    r.color?.label?.let { Field("اللون", Labels.color(it)!!) }
                    if (r.plate != null) {
                        Field("الثقة", "${Labels.percent(r.plateConfidence)} • ${r.votes}/${r.framesRead} صور متفقة")
                    }
                }
                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Thumb(r.vehicleImage, 120.dp, 80.dp)
                    Thumb(r.plateImage, 120.dp, 36.dp)
                }
            }
            if (r.status != VehicleResult.Status.READING) {
                Spacer(Modifier.height(8.dp))
                Button(onClick = onSave, modifier = Modifier.fillMaxWidth()) {
                    Icon(Icons.Filled.Save, null)
                    Spacer(Modifier.width(8.dp))
                    Text("حفظ فالسجل")
                }
            }
        }
    }
}

@Composable
fun PlateBadge(text: String, modifier: Modifier = Modifier) {
    // Plates are always read left to right, even inside the Arabic UI.
    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
        Text(
            text,
            modifier = modifier
                .background(Color.White, RoundedCornerShape(6.dp))
                .border(BorderStroke(2.dp, Color.Black), RoundedCornerShape(6.dp))
                .padding(horizontal = 12.dp, vertical = 6.dp),
            color = Color.Black, fontSize = 26.sp, fontWeight = FontWeight.Bold,
        )
    }
}

@Composable
private fun Field(name: String, value: String) {
    Row {
        Text("$name: ", color = Color(0xFF90A4AE), fontSize = 14.sp)
        Text(value, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun Thumb(bmp: Bitmap?, w: androidx.compose.ui.unit.Dp, h: androidx.compose.ui.unit.Dp) {
    if (bmp == null) return
    Image(
        bmp.asImageBitmap(), null, contentScale = ContentScale.Fit,
        modifier = Modifier.size(w, h).background(Color.Black, RoundedCornerShape(6.dp)),
    )
}

@Composable
fun EditPlateDialog(initial: String, onDismiss: () -> Unit, onConfirm: (String) -> Unit) {
    var text by remember { mutableStateOf(initial) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("تصحيح الرقم") },
        text = {
            Column {
                Text("مثال مغربي: 12345 | ب | 6", fontSize = 13.sp)
                CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                    OutlinedTextField(text, { text = it }, singleLine = true)
                }
            }
        },
        confirmButton = { TextButton(onClick = { onConfirm(text) }) { Text("تأكيد") } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("إلغاء") } },
    )
}

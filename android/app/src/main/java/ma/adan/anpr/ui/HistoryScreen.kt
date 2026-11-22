package ma.adan.anpr.ui

import android.graphics.BitmapFactory
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material3.Card
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import ma.adan.anpr.data.SavedVehicle
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun HistoryScreen(items: List<SavedVehicle>, onDelete: (Long) -> Unit, onBack: () -> Unit) {
    BackHandler(onBack = onBack)
    var query by remember { mutableStateOf("") }
    val shown = items.filter { v ->
        query.isBlank() || listOfNotNull(v.plate, v.makeModel).any { it.contains(query.trim(), ignoreCase = true) }
    }
    val fmt = remember { SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US) }

    Column(Modifier.fillMaxSize().background(Color(0xFF0B1220)).safeDrawingPadding().padding(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "رجوع", tint = Color.White) }
            Text("السجل (${items.size})", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
        }
        OutlinedTextField(
            query, { query = it }, singleLine = true, modifier = Modifier.fillMaxWidth(),
            placeholder = { Text("قلّب بالرقم ولا بالماركة") },
        )
        if (shown.isEmpty()) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text("ماكاين والو", color = Color.Gray)
            }
        }
        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 8.dp)) {
            items(shown, key = { it.id }) { v ->
                Card(Modifier.fillMaxWidth()) {
                    Row(Modifier.padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        val thumb = remember(v.vehiclePath) {
                            v.vehiclePath?.let { p ->
                                BitmapFactory.decodeFile(p, BitmapFactory.Options().apply { inSampleSize = 4 })
                            }
                        }
                        thumb?.let {
                            Image(
                                it.asImageBitmap(), null, contentScale = ContentScale.Crop,
                                modifier = Modifier.size(84.dp, 60.dp).background(Color.Black, RoundedCornerShape(6.dp)),
                            )
                        }
                        Column(Modifier.weight(1f).padding(horizontal = 8.dp)) {
                            PlateBadge(v.plate ?: "— — —")
                            Text(
                                listOfNotNull(
                                    Labels.vehicleClass(v.vehicleClass), Labels.body(v.bodyType), v.makeModel, Labels.color(v.color),
                                ).joinToString(" • "),
                                fontSize = 13.sp,
                            )
                            Text(fmt.format(Date(v.timeMs)), fontSize = 12.sp, color = Color.Gray)
                        }
                        IconButton(onClick = { onDelete(v.id) }) { Icon(Icons.Filled.Delete, "حذف") }
                    }
                }
            }
        }
    }
}

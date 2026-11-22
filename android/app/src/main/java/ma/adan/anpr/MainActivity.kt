package ma.adan.anpr

import android.Manifest
import android.app.Application
import android.content.pm.PackageManager
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import ma.adan.anpr.data.HistoryStore
import ma.adan.anpr.data.SavedVehicle
import ma.adan.anpr.scan.ScannerEngine
import ma.adan.anpr.scan.VehicleResult
import ma.adan.anpr.ui.HistoryScreen
import ma.adan.anpr.ui.ScannerScreen

class MainViewModel(app: Application) : AndroidViewModel(app) {
    val engine = ScannerEngine(app).also { it.load() }
    private val store = HistoryStore(app)
    val saved = MutableStateFlow<List<SavedVehicle>>(emptyList())

    /** track id -> id of its saved record, so a vehicle is saved once (and updated when edited). */
    private val savedTracks = HashMap<Int, Long>()

    init {
        viewModelScope.launch(Dispatchers.IO) { saved.value = store.list() }
        // Every finished reading goes to the history automatically.
        viewModelScope.launch {
            engine.state.collect { st ->
                val r = st.result ?: return@collect
                if (r.status != VehicleResult.Status.READING && r.trackId !in savedTracks) save(r)
            }
        }
    }

    private fun save(r: VehicleResult) {
        val id = savedTracks.getOrPut(r.trackId) { System.currentTimeMillis() }
        viewModelScope.launch(Dispatchers.IO) {
            store.save(
                SavedVehicle(
                    id = id, timeMs = r.timeMs,
                    plate = r.plate?.text, plateFormat = r.plate?.format?.name, plateConfidence = r.plateConfidence,
                    vehicleClass = r.vehicleClass, bodyType = r.bodyType?.label,
                    makeModel = r.makeModel?.label, makeConfidence = r.makeModel?.conf ?: 0f,
                    color = r.color?.label, vehiclePath = null, platePath = null,
                ),
                r.vehicleImage, r.plateImage,
            )
            saved.value = store.list()
        }
    }

    /** Manual correction: of the live result, or of the saved detection shown ([savedId]). */
    fun editPlate(savedId: Long?, text: String) {
        val live = engine.state.value.result
        if (live != null) {
            engine.updatePlate(text)
            engine.state.value.result?.let(::save)
            return
        }
        val last = saved.value.firstOrNull { it.id == savedId } ?: saved.value.firstOrNull() ?: return
        viewModelScope.launch(Dispatchers.IO) {
            store.update(last.copy(plate = text.trim().ifEmpty { null }, plateConfidence = 1f))
            saved.value = store.list()
        }
    }

    fun delete(id: Long) = viewModelScope.launch(Dispatchers.IO) {
        store.delete(id)
        saved.value = store.list()
    }

    override fun onCleared() = engine.close()
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            MaterialTheme(colorScheme = darkColorScheme()) {
                CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) { App() }
            }
        }
    }
}

@Composable
private fun App(vm: MainViewModel = viewModel()) {
    val context = LocalContext.current
    var granted by remember {
        mutableStateOf(ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED)
    }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted = it }
    LaunchedEffect(Unit) { if (!granted) launcher.launch(Manifest.permission.CAMERA) }

    if (!granted) {
        Column(
            Modifier.fillMaxSize().background(Color.Black).padding(24.dp),
            verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text("التطبيق محتاج الكاميرا باش يقرا البلايك.", color = Color.White)
            Button(onClick = { launcher.launch(Manifest.permission.CAMERA) }, modifier = Modifier.padding(top = 16.dp)) {
                Text("عطي الإذن")
            }
        }
        return
    }

    val state by vm.engine.state.collectAsState()
    val saved by vm.saved.collectAsState()
    var showHistory by remember { mutableStateOf(false) }

    if (showHistory) {
        HistoryScreen(saved, onDelete = { vm.delete(it) }, onBack = { showHistory = false })
    } else {
        ScannerScreen(
            vm.engine, state, saved,
            onEditPlate = vm::editPlate,
            onOpenHistory = { showHistory = true },
        )
    }
}

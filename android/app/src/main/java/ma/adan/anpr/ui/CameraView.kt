package ma.adan.anpr.ui

import android.graphics.Bitmap
import android.graphics.Matrix
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraMetadata
import android.hardware.camera2.CaptureRequest
import android.util.Log
import android.util.Size
import androidx.annotation.OptIn
import androidx.camera.camera2.interop.Camera2CameraControl
import androidx.camera.camera2.interop.Camera2CameraInfo
import androidx.camera.camera2.interop.CaptureRequestOptions
import androidx.camera.camera2.interop.ExperimentalCamera2Interop
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.AspectRatioStrategy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import ma.adan.anpr.scan.ScannerEngine
import java.util.concurrent.Executors

/**
 * Camera preview + frame analysis. Preview and analysis use the same aspect
 * ratio, so boxes computed on analysis frames line up with the preview.
 *
 * [fastShutter] switches to a 1/1000 s exposure so moving cars are not blurred
 * (needs good light; not every phone allows it). [onFastShutterSupported]
 * reports whether the phone supports it.
 */
@Composable
fun CameraView(
    engine: ScannerEngine,
    fastShutter: Boolean,
    onFastShutterSupported: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
    fill: Boolean = false,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val previewView = remember {
        PreviewView(context).apply {
            implementationMode = PreviewView.ImplementationMode.COMPATIBLE
        }
    }
    var camera by remember { mutableStateOf<Camera?>(null) }
    val executor = remember { Executors.newSingleThreadExecutor() }

    DisposableEffect(lifecycleOwner) {
        val future = ProcessCameraProvider.getInstance(context)
        future.addListener({
            val provider = future.get()
            val selector = ResolutionSelector.Builder()
                .setAspectRatioStrategy(AspectRatioStrategy.RATIO_16_9_FALLBACK_AUTO_STRATEGY)
                .setResolutionStrategy(
                    ResolutionStrategy(Size(1920, 1080), ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER)
                )
                .build()
            val preview = Preview.Builder().setResolutionSelector(selector).build()
                .also { it.surfaceProvider = previewView.surfaceProvider }
            val analysis = ImageAnalysis.Builder()
                .setResolutionSelector(selector)
                .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
                .build()
            analysis.setAnalyzer(executor) { image ->
                try {
                    val bmp = image.toBitmap()
                    val rot = image.imageInfo.rotationDegrees
                    val upright = if (rot == 0) bmp else
                        Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, Matrix().apply { postRotate(rot.toFloat()) }, true)
                    engine.onFrame(upright, System.currentTimeMillis())
                } catch (t: Throwable) {
                    Log.e("CameraView", "frame", t)
                } finally {
                    image.close()
                }
            }
            provider.unbindAll()
            camera = provider.bindToLifecycle(lifecycleOwner, CameraSelector.DEFAULT_BACK_CAMERA, preview, analysis)
            onFastShutterSupported(supportsManualExposure(camera!!))
        }, ContextCompat.getMainExecutor(context))

        onDispose {
            runCatching { future.get().unbindAll() }
        }
    }

    LaunchedEffect(camera, fastShutter) {
        camera?.let { applyShutter(it, fastShutter) }
    }

    AndroidView(factory = { previewView }, modifier = modifier, update = {
        it.scaleType = if (fill) PreviewView.ScaleType.FILL_CENTER else PreviewView.ScaleType.FIT_CENTER
    })
}

@OptIn(ExperimentalCamera2Interop::class)
private fun supportsManualExposure(camera: Camera): Boolean {
    val info = Camera2CameraInfo.from(camera.cameraInfo)
    val caps = info.getCameraCharacteristic(CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES) ?: return false
    val range = info.getCameraCharacteristic(CameraCharacteristics.SENSOR_INFO_EXPOSURE_TIME_RANGE) ?: return false
    return CameraMetadata.REQUEST_AVAILABLE_CAPABILITIES_MANUAL_SENSOR in caps && range.lower <= FAST_EXPOSURE_NS
}

@OptIn(ExperimentalCamera2Interop::class)
private fun applyShutter(camera: Camera, fast: Boolean) {
    val control = Camera2CameraControl.from(camera.cameraControl)
    if (!fast || !supportsManualExposure(camera)) {
        control.captureRequestOptions = CaptureRequestOptions.Builder().build()
        return
    }
    val info = Camera2CameraInfo.from(camera.cameraInfo)
    val iso = info.getCameraCharacteristic(CameraCharacteristics.SENSOR_INFO_SENSITIVITY_RANGE)
        ?.let { 1600.coerceIn(it.lower, it.upper) } ?: 800
    control.captureRequestOptions = CaptureRequestOptions.Builder()
        .setCaptureRequestOption(CaptureRequest.CONTROL_AE_MODE, CaptureRequest.CONTROL_AE_MODE_OFF)
        .setCaptureRequestOption(CaptureRequest.SENSOR_EXPOSURE_TIME, FAST_EXPOSURE_NS)
        .setCaptureRequestOption(CaptureRequest.SENSOR_SENSITIVITY, iso)
        .build()
}

private const val FAST_EXPOSURE_NS = 1_000_000L // 1/1000 s

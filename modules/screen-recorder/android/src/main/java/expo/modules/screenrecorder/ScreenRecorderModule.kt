package expo.modules.screenrecorder

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.media.MediaMetadataRetriever
import android.media.projection.MediaProjectionConfig
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.net.Uri
import androidx.core.content.ContextCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

class RecorderException(message: String) : CodedException("ScreenRecorder: $message")

/**
 * Android port of ios/ScreenRecorderModule.swift (ReplayKit). Same JS surface: start() asks the system for
 * screen-capture consent (Android shows its own dialog every time — the token is single-use), stop() writes an
 * .mp4 into the caches directory and reports its size, discard() throws the current recording away.
 */
class ScreenRecorderModule : Module() {
  private var pending: Promise? = null
  private val context: Context get() = appContext.reactContext ?: throw RecorderException("no Android context")

  override fun definition() = ModuleDefinition {
    Name("ScreenRecorder")

    Function("isAvailable") { true }
    Function("isRecording") { ScreenRecordService.isRecording }

    AsyncFunction("start") { promise: Promise ->
      val activity = appContext.throwingActivity
      // a previous recording still open (stop failed or the screen was left mid-recording): drop it first
      ScreenRecordService.instance?.stopRecording()?.delete()
      ScreenRecordService.finishedOnItsOwn?.delete()
      ScreenRecordService.finishedOnItsOwn = null
      pending?.reject(RecorderException("superseded by a new start()"))
      pending = promise
      val mpm = activity.getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
      // Android 14+ defaults the consent dialog to "a single app", which then asks the user to pick one (and does
      // not list the app itself); asking for the whole display keeps it to one tap on "Start"
      val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) mpm.createScreenCaptureIntent(MediaProjectionConfig.createConfigForDefaultDisplay()) else mpm.createScreenCaptureIntent()
      activity.startActivityForResult(intent, REQUEST_CODE)
    }

    OnActivityResult { activity, payload ->
      if (payload.requestCode != REQUEST_CODE) return@OnActivityResult
      val promise = pending ?: return@OnActivityResult
      pending = null
      val data = payload.data
      if (payload.resultCode != Activity.RESULT_OK || data == null) {
        promise.reject(RecorderException("screen recording was not allowed. Tap 'Model it' again and choose 'Start now'."))
        return@OnActivityResult
      }
      val dir = File(context.cacheDir, "recordings").apply { mkdirs() }
      val out = File(dir, "rec-${System.currentTimeMillis() / 1000}.mp4")
      ScreenRecordService.onStarted = { err ->
        if (err == null) promise.resolve(mapOf("alreadyRecording" to false, "retried" to false, "startedAt" to System.currentTimeMillis() / 1000.0))
        else promise.reject(RecorderException(err))
      }
      val intent = Intent(activity, ScreenRecordService::class.java)
        .putExtra(ScreenRecordService.EXTRA_RESULT_CODE, payload.resultCode)
        .putExtra(ScreenRecordService.EXTRA_DATA, data)
        .putExtra(ScreenRecordService.EXTRA_OUT, out.absolutePath)
      ContextCompat.startForegroundService(activity, intent)
    }

    AsyncFunction("stop") {
      val wall = if (ScreenRecordService.startedAtMs > 0) (System.currentTimeMillis() - ScreenRecordService.startedAtMs) / 1000.0 else 0.0
      val file = ScreenRecordService.instance?.stopRecording()
        ?: ScreenRecordService.finishedOnItsOwn?.also { ScreenRecordService.finishedOnItsOwn = null }
        ?: throw RecorderException("not recording")
      var w = 0; var h = 0; var duration = 0.0
      val mmr = MediaMetadataRetriever()
      try {
        mmr.setDataSource(file.absolutePath)
        val w0 = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
        val h0 = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
        val rot = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
        if (rot == 90 || rot == 270) { w = h0; h = w0 } else { w = w0; h = h0 }
        duration = (mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L) / 1000.0
      } catch (e: Exception) {
        throw RecorderException("stop failed: the recording is unreadable (${e.message})")
      } finally {
        try { mmr.release() } catch (_: Throwable) {}
      }
      mapOf("uri" to Uri.fromFile(file).toString(), "width" to w, "height" to h, "duration" to duration, "wallSeconds" to wall, "bytes" to file.length())
    }

    AsyncFunction("discard") {
      ScreenRecordService.instance?.stopRecording()?.delete()
      ScreenRecordService.finishedOnItsOwn?.delete()
      ScreenRecordService.finishedOnItsOwn = null
      null
    }

    /** Screen size in dp + density (what Dimensions.get('screen') reports), so JS can normalise crop rects. */
    Function("screenInfo") {
      val dm = context.resources.displayMetrics
      mapOf("width" to dm.widthPixels / dm.density, "height" to dm.heightPixels / dm.density, "scale" to dm.density)
    }
  }

  companion object { private const val REQUEST_CODE = 0x5EC0 }
}

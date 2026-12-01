package expo.modules.screenrecorder

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.MediaRecorder
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.DisplayMetrics
import android.util.Log
import android.view.WindowManager
import androidx.core.app.NotificationCompat
import java.io.File

/**
 * The Android counterpart of ReplayKit's in-app recording: the whole screen is mirrored onto a MediaRecorder
 * surface through a MediaProjection. Android 14+ only hands out the projection to a running foreground service
 * of type mediaProjection, so the recorder lives in this service; the module talks to it through the companion.
 * Video only (no microphone, no app audio — the pipeline never looks at sound).
 */
class ScreenRecordService : Service() {
  companion object {
    private const val TAG = "ScreenRecorder"
    private const val CHANNEL = "movelab.recording"
    private const val NOTIFICATION_ID = 0x5EC
    const val EXTRA_RESULT_CODE = "resultCode"
    const val EXTRA_DATA = "data"
    const val EXTRA_OUT = "out"

    @Volatile var instance: ScreenRecordService? = null
    @Volatile var isRecording = false
    /** set by the module before starting the service; called once with null (running) or an error message */
    @Volatile var onStarted: ((String?) -> Unit)? = null
    /** a recording the system ended on its own (status-bar "stop", screen lock): kept for the next stop() */
    @Volatile var finishedOnItsOwn: File? = null
    @Volatile var startedAtMs = 0L
  }

  private var projection: MediaProjection? = null
  private var recorder: MediaRecorder? = null
  private var display: VirtualDisplay? = null
  private var outFile: File? = null
  private var recordedSize = Pair(0, 0)

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent == null) { stopSelf(); return START_NOT_STICKY }
    instance = this
    val notif = notification()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(NOTIFICATION_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION)
    } else {
      startForeground(NOTIFICATION_ID, notif)
    }
    val cb = onStarted
    onStarted = null
    try {
      val code = intent.getIntExtra(EXTRA_RESULT_CODE, 0)
      @Suppress("DEPRECATION")
      val data: Intent = (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) intent.getParcelableExtra(EXTRA_DATA, Intent::class.java) else intent.getParcelableExtra(EXTRA_DATA))
        ?: throw IllegalStateException("no screen capture token")
      val out = File(intent.getStringExtra(EXTRA_OUT) ?: throw IllegalStateException("no output path"))
      begin(code, data, out)
      isRecording = true
      startedAtMs = System.currentTimeMillis()
      cb?.invoke(null)
    } catch (e: Throwable) {
      Log.w(TAG, "start failed", e)
      release(deleteFile = true)
      cb?.invoke(e.message ?: e.toString())
      finish()
    }
    return START_NOT_STICKY
  }

  private fun begin(code: Int, data: Intent, out: File) {
    val mpm = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
    val mp = mpm.getMediaProjection(code, data) ?: throw IllegalStateException("screen capture was not granted")
    // Android 14 insists on a callback before the virtual display exists
    mp.registerCallback(object : MediaProjection.Callback() {
      override fun onStop() {
        // the user stopped the cast from the status bar, or the system did (lock, another capture)
        if (isRecording) {
          val f = stopRecording()
          if (f != null) finishedOnItsOwn = f
        }
      }
    }, Handler(Looper.getMainLooper()))

    val (w, h, dpi) = recordingSize()
    recordedSize = Pair(w, h)
    @Suppress("DEPRECATION")
    val rec = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) MediaRecorder(this) else MediaRecorder()
    rec.setVideoSource(MediaRecorder.VideoSource.SURFACE)
    rec.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
    rec.setVideoEncoder(MediaRecorder.VideoEncoder.H264)
    rec.setVideoSize(w, h)
    rec.setVideoFrameRate(30)
    rec.setVideoEncodingBitRate((w.toLong() * h * 4).toInt().coerceIn(4_000_000, 12_000_000))
    rec.setOutputFile(out.absolutePath)
    rec.prepare()
    val vd = mp.createVirtualDisplay("MoveLab", w, h, dpi, DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, rec.surface, null, null)
    rec.start()
    projection = mp
    recorder = rec
    display = vd
    outFile = out
  }

  /** Full screen in pixels, scaled so the long side is at most 1920 (encoder-safe), both sides even. */
  private fun recordingSize(): Triple<Int, Int, Int> {
    val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
    var w: Int; var h: Int
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      val b = wm.maximumWindowMetrics.bounds
      w = b.width(); h = b.height()
    } else {
      val dm = DisplayMetrics()
      @Suppress("DEPRECATION")
      wm.defaultDisplay.getRealMetrics(dm)
      w = dm.widthPixels; h = dm.heightPixels
    }
    val dpi = resources.configuration.densityDpi
    val k = 1920.0 / maxOf(w, h)
    if (k < 1) { w = (w * k).toInt(); h = (h * k).toInt() }
    w -= w % 2; h -= h % 2
    return Triple(w, h, dpi)
  }

  /** Stops and finalises the file. Returns null when nothing usable was written. Safe to call twice. */
  @Synchronized
  fun stopRecording(): File? {
    if (!isRecording) return null
    isRecording = false
    val f = outFile
    var ok = true
    try { recorder?.stop() } catch (e: RuntimeException) { ok = false; Log.w(TAG, "recorder.stop failed (nothing recorded?)", e) }
    release(deleteFile = !ok)
    finish()
    return if (ok) f else null
  }

  private fun release(deleteFile: Boolean) {
    try { display?.release() } catch (_: Throwable) {}
    try { recorder?.reset(); recorder?.release() } catch (_: Throwable) {}
    try { projection?.stop() } catch (_: Throwable) {}
    if (deleteFile) outFile?.delete()
    display = null; recorder = null; projection = null
    if (deleteFile) outFile = null
  }

  private fun finish() {
    instance = null
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) stopForeground(STOP_FOREGROUND_REMOVE) else @Suppress("DEPRECATION") stopForeground(true)
    stopSelf()
  }

  override fun onDestroy() {
    if (isRecording) { val f = stopRecording(); if (f != null) finishedOnItsOwn = f }
    instance = null
    super.onDestroy()
  }

  private fun notification(): Notification {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (nm.getNotificationChannel(CHANNEL) == null) {
        nm.createNotificationChannel(NotificationChannel(CHANNEL, "Reel recording", NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) })
      }
    }
    return NotificationCompat.Builder(this, CHANNEL)
      .setSmallIcon(android.R.drawable.presence_video_online)
      .setContentTitle("MoveLab is recording the reel")
      .setContentText("The recording is deleted after the figure is made.")
      .setOngoing(true)
      .setSilent(true)
      .build()
  }
}

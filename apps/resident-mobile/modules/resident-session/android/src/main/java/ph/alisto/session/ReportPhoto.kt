package ph.alisto.session

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.media.ExifInterface
import android.net.Uri
import android.util.Base64
import java.io.ByteArrayOutputStream
import java.io.File
import kotlin.math.ceil
import kotlin.math.roundToInt

internal fun prepareReportPhoto(cache: File, uri: String): String {
  // Expo ImagePicker exports a local copy. Never open arbitrary caller-supplied paths.
  val source = File(requireNotNull(Uri.parse(uri).path)).canonicalFile
  require(source.path.startsWith(cache.canonicalPath + File.separator) && source.length() in 1L..32_000_000L) {
    "Choose a readable photo under 32 MB."
  }
  val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
  BitmapFactory.decodeFile(source.path, bounds)
  require(bounds.outWidth > 0 && bounds.outHeight > 0 && bounds.outWidth.toLong() * bounds.outHeight <= 64_000_000L) {
    "Choose a readable photo of at most 64 megapixels."
  }
  val longest = maxOf(bounds.outWidth, bounds.outHeight)
  val ratio = minOf(1.0, 1600.0 / longest)
  val w = maxOf(1, (bounds.outWidth * ratio).roundToInt())
  val h = maxOf(1, (bounds.outHeight * ratio).roundToInt())
  var sample = 1
  while (ceil(longest.toDouble() / sample) > 3200) sample *= 2
  val bitmap = requireNotNull(BitmapFactory.decodeFile(source.path, BitmapFactory.Options().apply { inSampleSize = sample })) { "Could not decode this photo." }
  try {
    val orientation = try { ExifInterface(source.path).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1) } catch (_: java.io.IOException) { 1 }
    val swap = orientation in 5..8
    val output = Bitmap.createBitmap(if (swap) h else w, if (swap) w else h, Bitmap.Config.ARGB_8888)
    try {
      Canvas(output).apply {
        drawColor(Color.WHITE)
        translate(output.width / 2f, output.height / 2f)
        if (orientation in listOf(2, 4, 5, 7)) scale(-1f, 1f)
        rotate(when (orientation) { 3, 4 -> 180f; 5, 6 -> 90f; 7, 8 -> 270f; else -> 0f })
        drawBitmap(bitmap, null, RectF(-w / 2f, -h / 2f, w / 2f, h / 2f), Paint(Paint.FILTER_BITMAP_FLAG))
      }
      val bytes = ByteArrayOutputStream()
      check(output.compress(Bitmap.CompressFormat.JPEG, 72, bytes) && bytes.size() in 1 until 4_000_000) { "Could not prepare a photo under 4 MB." }
      return Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP)
    } finally { output.recycle() }
  } finally { bitmap.recycle() }
}

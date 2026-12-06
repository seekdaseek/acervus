package expo.modules.acervuswidget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Home-screen widget: heap size, average cost, next run. Reads the last summary the app wrote; it makes no network calls. */
class AcervusWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    for (id in ids) manager.updateAppWidget(id, render(context))
  }

  companion object {
    const val PREFS = "acervus_widget"
    const val KEY = "summary"

    fun render(context: Context): RemoteViews {
      val views = RemoteViews(context.packageName, R.layout.acervus_widget)
      val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null)
      if (raw != null) {
        try {
          val j = JSONObject(raw)
          views.setTextViewText(R.id.acervus_widget_heap, j.optString("heap", "No plan yet"))
          views.setTextViewText(R.id.acervus_widget_avg, j.optString("avg", ""))
          val nextTs = j.optLong("nextRunTs", 0L)
          views.setTextViewText(
            R.id.acervus_widget_next,
            if (nextTs > 0) "Next run " + SimpleDateFormat("EEE d MMM", Locale.getDefault()).format(Date(nextTs * 1000)) else j.optString("note", "")
          )
        } catch (e: Exception) { /* keep the defaults */ }
      }
      val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
      if (launch != null) {
        val pi = PendingIntent.getActivity(context, 0, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        views.setOnClickPendingIntent(R.id.acervus_widget_root, pi)
      }
      return views
    }

    fun refreshAll(context: Context) {
      val mgr = AppWidgetManager.getInstance(context)
      val ids = mgr.getAppWidgetIds(ComponentName(context, AcervusWidgetProvider::class.java))
      for (id in ids) mgr.updateAppWidget(id, render(context))
    }
  }
}

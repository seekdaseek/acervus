package expo.modules.acervuswidget

import android.content.Context
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class AcervusWidgetModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AcervusWidget")

    // The app writes the last heap summary (JSON) and the widget redraws from it.
    Function("update") { json: String ->
      val ctx = appContext.reactContext ?: return@Function false
      ctx.getSharedPreferences(AcervusWidgetProvider.PREFS, Context.MODE_PRIVATE).edit().putString(AcervusWidgetProvider.KEY, json).apply()
      AcervusWidgetProvider.refreshAll(ctx)
      true
    }
  }
}

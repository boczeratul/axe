package io.axeos.attach

import android.content.pm.PackageManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class AttachModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("Attach")

    AsyncFunction("hasCamera") { appContext.reactContext?.packageManager?.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY) == true }

    View(PasteView::class) {
      Events("onPasted")
      Prop("longText") { view: PasteView, characters: Int -> view.longText = characters }
    }
  }
}

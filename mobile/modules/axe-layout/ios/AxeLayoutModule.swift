import ExpoModulesCore
import UIKit

public class AxeLayoutModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AxeLayout")
    View(RegionView.self) {
      Events("onRegion")
    }
  }
}

// UIKit supplies the interactive margins in the region's frame. Query in
// window coordinates on each layout, including after a scene resize.
final class RegionView: ExpoView {
  let onRegion = EventDispatcher()
  private var previous: CGRect?

  override func layoutSubviews() {
    super.layoutSubviews()
    #if compiler(>=6.4)
    if #available(iOS 27.1, *), let window {
      let region = window.reservedRegions(kind: .division).first?.frame ?? .zero
      guard previous != region else { return }
      previous = region
      onRegion(["x": region.minX, "y": region.minY, "width": region.width, "height": region.height])
    }
    #endif
  }
}

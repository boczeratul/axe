import ExpoModulesCore

public class FoldModule: Module {
  public func definition() -> ModuleDefinition {
    Name("Fold")
    View(FoldView.self) { Events("onFold") }
  }
}

final class FoldView: ExpoView {
  let onFold = EventDispatcher()
  private var last: [String: CGFloat] = [:]

  override func safeAreaInsetsDidChange() {
    super.safeAreaInsetsDidChange()
    setNeedsLayout()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    #if compiler(>=6.4)
    if #available(iOS 27.1, *), let window {
      // Reading during layout lets UIKit invalidate this view when the division moves.
      let frame = window.reservedRegions(kind: .division).first?.frame ?? .zero
      // The reported status bar frame can be horizontal even with a vertical bar.
      let right = window.safeAreaInsets.right
      let strip = CGRect(x: window.bounds.maxX - right, y: 0, width: right, height: window.bounds.height)
      let edge = traitCollection.verticalBarEdge
      let trailing = traitCollection.layoutDirection == .rightToLeft ? edge == .leading : edge == .trailing
      let end = window.reservedRegions(kind: .occlusion)
        .map(\.frame).filter { $0.intersects(strip) }.map(\.maxY).max()
      let values = ["x": frame.minX, "y": frame.minY, "width": frame.width, "height": frame.height,
                    "statusEnd": trailing ? (end ?? 0) : 0, "windowWidth": window.bounds.width]
      guard values != last else { return }
      last = values
      onFold(values)
    }
    #endif
  }
}

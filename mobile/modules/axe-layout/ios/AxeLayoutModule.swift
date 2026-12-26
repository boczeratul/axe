import ExpoModulesCore
import UIKit

public class AxeLayoutModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AxeLayout")
    View(RegionView.self) {
      Events("onRegion", "onResize")
      Prop("divider") { (view: RegionView, bounds: [Double]) in
        view.divider = bounds.map { CGFloat($0) }
      }
    }
  }
}

// UIKit supplies the interactive margins in the region's frame. Query in
// window coordinates on each layout, including after a scene resize.
final class RegionView: ExpoView, UIGestureRecognizerDelegate {
  let onResize = EventDispatcher()
  private let guide = UIView()
  private var grabOffset: CGFloat = 0
  private lazy var pan = UIPanGestureRecognizer(target: self, action: #selector(drag))
  private lazy var reset = UITapGestureRecognizer(target: self, action: #selector(restore))
  // Left limit, current position, right limit, in workspace points.
  var divider: [CGFloat] = [] {
    didSet {
      guard oldValue != divider else { return }
      // A live layout echoes the current x. Only a change in the limits
      // (including a fold or dismissal) should interrupt the recognizer.
      if divider.count == 3 && oldValue.count == 3 &&
          oldValue[0] == divider[0] && oldValue[2] == divider[2] { return }
      guide.removeFromSuperview()
      pan.isEnabled = false
      pan.isEnabled = divider.count == 3
      reset.isEnabled = pan.isEnabled
    }
  }

  override func willMove(toWindow next: UIWindow?) {
    super.willMove(toWindow: next)
    for recognizer in [pan as UIGestureRecognizer, reset] {
      recognizer.view?.removeGestureRecognizer(recognizer)
      recognizer.delegate = self
      recognizer.delaysTouchesBegan = false
      recognizer.delaysTouchesEnded = false
      next?.addGestureRecognizer(recognizer)
    }
    reset.numberOfTapsRequired = 2
    reset.cancelsTouchesInView = false
    pan.maximumNumberOfTouches = 1
  }

  // Observe the strip on the window so normal touches hit the views below.
  func gestureRecognizer(_ recognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
    let point = touch.location(in: self)
    guard divider.count == 3, bounds.contains(point), abs(point.x - divider[1]) <= 22 else { return false }
    if recognizer === pan { grabOffset = point.x - divider[1] }
    return true
  }

  override func gestureRecognizerShouldBegin(_ recognizer: UIGestureRecognizer) -> Bool {
    guard recognizer === pan else { return true }
    let v = pan.velocity(in: self)
    return abs(v.x) > abs(v.y)
  }

  @objc private func restore() { onResize(["x": -1]) }

  @objc private func drag() {
    guard divider.count == 3 else { return }
    let x = min(divider[2], max(divider[0], pan.location(in: self).x - grabOffset))
    switch pan.state {
    case .began, .changed:
      if pan.state == .began {
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        guide.backgroundColor = .systemBlue
        guide.isUserInteractionEnabled = false
        addSubview(guide)
      }
      guide.frame = CGRect(x: x - 1, y: 0, width: 2, height: bounds.height)
      onResize(["x": x, "moving": true])
    case .ended:
      guide.removeFromSuperview()
      onResize(["x": x])
    default:
      guide.removeFromSuperview()
      onResize(["x": divider[1], "cancelled": true])
    }
  }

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

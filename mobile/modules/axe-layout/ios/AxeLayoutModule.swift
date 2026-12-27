import ExpoModulesCore
import UIKit

public class AxeLayoutModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AxeLayout")
    View(RegionView.self) {
      Events("onRegion", "onResize", "onHoverGrip")
      Prop("divider") { (view: RegionView, bounds: [Double]) in
        view.divider = bounds.map { CGFloat($0) }
      }
    }
    View(SendCommandView.self) {
      Events("onSendCommand")
    }
  }
}

// Only the focused editor's ancestors participate in UIKit's responder chain.
// Keep the command installed even for empty drafts so it can't insert a newline.
final class SendCommandView: ExpoView {
  let onSendCommand = EventDispatcher()

  override var keyCommands: [UIKeyCommand]? {
    let send = UIKeyCommand(input: "\r", modifierFlags: .command, action: #selector(submitDraft))
    send.title = "Send"
    send.discoverabilityTitle = "Send"
    send.wantsPriorityOverSystemBehavior = true
    if #available(iOS 26.0, *) { send.repeatBehavior = .nonRepeatable }
    return [send]
  }

  @objc private func submitDraft() {
    func editor(in view: UIView) -> UITextView? {
      if view.isFirstResponder { return view as? UITextView }
      for child in view.subviews {
        if let field = editor(in: child) { return field }
      }
      return nil
    }
    // Leave a live IME composition entirely to the input method.
    guard let field = editor(in: self), field.markedTextRange == nil else { return }
    onSendCommand()
  }
}

// UIKit supplies the interactive margins in the region's frame. Query in
// window coordinates on each layout, including after a scene resize.
final class RegionView: ExpoView, UIGestureRecognizerDelegate {
  let onResize = EventDispatcher()
  let onHoverGrip = EventDispatcher()
  private lazy var hover = UIHoverGestureRecognizer(target: self, action: #selector(trackPointer))
  private var highlighted = false

  @objc private func trackPointer() {
    let point = hover.location(in: self)
    let inside = hover.state != .ended && hover.state != .cancelled && divider.count == 3 &&
      bounds.contains(point) && abs(point.x - divider[1]) <= 22
    if inside != highlighted {
      highlighted = inside
      onHoverGrip(["inside": inside])
    }
  }

  // Give a horizontal grab priority over a list's pan. Vertical motion
  // fails gestureRecognizerShouldBegin and goes straight to the list.
  func gestureRecognizer(_ recognizer: UIGestureRecognizer,
                         shouldBeRequiredToFailBy other: UIGestureRecognizer) -> Bool {
    recognizer === pan && other === (other.view as? UIScrollView)?.panGestureRecognizer
  }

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
      pan.isEnabled = false
      pan.isEnabled = divider.count == 3
      reset.isEnabled = pan.isEnabled
    }
  }

  override func willMove(toWindow next: UIWindow?) {
    super.willMove(toWindow: next)
    hover.view?.removeGestureRecognizer(hover)
    next?.addGestureRecognizer(hover)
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
      }
      onResize(["x": x, "moving": true])
    case .ended:
      onResize(["x": x])
    default:
      onResize(["x": divider[1], "cancelled": true])
    }
  }

  let onRegion = EventDispatcher()
  private var previous: [String: CGFloat]?

  override func safeAreaInsetsDidChange() {
    super.safeAreaInsetsDidChange()
    setNeedsLayout()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    #if compiler(>=6.4)
    if #available(iOS 27.1, *), let window {
      let region = window.reservedRegions(kind: .division).first?.frame ?? .zero
      // UIKit tracks reserved-region reads during layout. The status bar
      // frame alone can be a thin horizontal strip even with vertical bars.
      let right = window.safeAreaInsets.right
      let strip = CGRect(x: window.bounds.maxX - right, y: 0, width: right, height: window.bounds.height)
      let end = window.reservedRegions(kind: .occlusion)
        .map(\.frame).filter { $0.intersects(strip) }.map(\.maxY).max()
      let edge = traitCollection.verticalBarEdge
      let onRight = traitCollection.layoutDirection == .rightToLeft ? edge == .leading : edge == .trailing
      let top = onRight ? end.map { convert(CGPoint(x: strip.midX, y: $0), from: window).y } : nil
      let values = ["x": region.minX, "y": region.minY, "width": region.width, "height": region.height,
                    "statusEnd": top ?? 0, "availableHeight": bounds.height, "windowWidth": window.bounds.width]
      guard previous != values else { return }
      previous = values
      onRegion(values)
    }
    #endif
  }
}

import ExpoModulesCore
import WebKit

private final class HistoryPan: UIPanGestureRecognizer {
  private(set) var startX: CGFloat = 0

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
    startX = touches.first?.location(in: view).x ?? 0
    super.touchesBegan(touches, with: event)
  }
}

final class BrowserView: ExpoView, WKNavigationDelegate {
  let onChange = EventDispatcher()
  let onLink = EventDispatcher()
  let onLeaveCanvas = EventDispatcher()
  var inCanvas = false
  private var web: WKWebView?
  private var historyPan: HistoryPan?
  private var portal: Portal?
  private var observer: NSKeyValueObservation?
  private var last: URL?
  // WebKit can revert web.url to the previous page after a provisional failure.
  private var pending: URL?
  var source: [String: String] = [:] {
    didSet {
      guard oldValue != source else { return }
      last = nil
      reloadView()
    }
  }

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    NotificationCenter.default.addObserver(
      self, selector: #selector(releasePage),
      name: UIApplication.didReceiveMemoryWarningNotification, object: nil)
    NotificationCenter.default.addObserver(
      self, selector: #selector(sessionChanged),
      name: Connection.changed, object: nil)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    web?.frame = bounds
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil { discard() } else if web == nil { reloadView() }
  }

  private func discard() {
    if let historyPan { removeGestureRecognizer(historyPan) }
    historyPan = nil
    pending = nil
    observer = nil
    web?.navigationDelegate = nil
    web?.stopLoading()
    web?.removeFromSuperview()
    web = nil
    portal = nil
  }

  @objc private func releasePage() {
    discard()
    DispatchQueue.main.async { [weak self] in self?.reloadView() }
  }

  @objc private func sessionChanged() {
    if portal != nil {
      onChange(["signIn": false, "error": false])
      reloadView()
    }
  }

  private func reloadView() {
    discard()
    guard window != nil, let initial = URL(string: source["url"] ?? ""),
      Origin(initial) != nil
    else { return }
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    var destination = last ?? initial
    if let id = source["profile"] {
      guard let connection = try? Connection.active(id) else { return }
      let handler = Portal(connection)
      guard let local = handler.local(destination) else { return }
      handler.failed = { [weak self] in self?.onChange(["signIn": true]) }
      config.allowsInlineMediaPlayback = true
      config.setURLSchemeHandler(handler, forURLScheme: "axe-portal")
      portal = handler
      destination = local
    }
    let page = WKWebView(frame: bounds, configuration: config)
    page.navigationDelegate = self
    // Recognize horizontal history drags at the edges of this pane, including
    // when the pane is inset in a sheet or beside another browser.
    let history = HistoryPan(target: self, action: #selector(navigate))
    history.maximumNumberOfTouches = 1
    addGestureRecognizer(history)
    historyPan = history
    page.scrollView.panGestureRecognizer.require(toFail: history)
    page.scrollView.contentInsetAdjustmentBehavior = .never
    page.allowsLinkPreview = false
    web = page
    addSubview(page)
    observer = page.observe(\.url, options: [.new]) { [weak self] _, _ in
      DispatchQueue.main.async { self?.report() }
    }
    page.load(URLRequest(url: destination))
  }

  override func gestureRecognizerShouldBegin(_ recognizer: UIGestureRecognizer) -> Bool {
    guard let pan = historyPan, recognizer === pan, let web else {
      return super.gestureRecognizerShouldBegin(recognizer)
    }
    let velocity = pan.velocity(in: web)
    let start = pan.startX
    guard abs(velocity.x) > abs(velocity.y) else { return false }
    // A Canvas divider owns 22 points on each side. Keep a full 24-point
    // history gesture beyond it, but only when there is room for another
    // pane on that side. A phone page retains its normal edge gestures.
    let frame = web.convert(web.bounds, to: window)
    let left: CGFloat = frame.minX >= 320 ? 46 : 24
    let right: CGFloat = (window?.bounds.width ?? 0) - frame.maxX >= 320 ? 46 : 24
    if velocity.x < 0 { return start > web.bounds.width - right && web.canGoForward }
    // On the first page WebKit's scroll view can swallow the outer React
    // gesture. Only a Canvas at the window edge may return to its host.
    return start < left && (web.canGoBack || (inCanvas && frame.minX <= (window?.safeAreaInsets.left ?? 0) + 1))
  }

  @objc private func navigate(_ pan: UIPanGestureRecognizer) {
    guard pan.state == .ended, let web else { return }
    let dx = pan.translation(in: web).x
    guard abs(dx) > 75 else { return }
    if dx < 0 { web.goForward() }
    else if web.canGoBack { web.goBack() }
    else if inCanvas { onLeaveCanvas([:]) }
  }

  func command(_ action: String) {
    switch action {
    case "back": web?.goBack()
    case "forward": web?.goForward()
    case "retry":
      if let pending, let web {
        web.load(URLRequest(url: pending))
      } else {
        reloadView()
      }
    case "reload":
      if let web, web.url != nil { web.reload() } else { reloadView() }
    case "signIn": try? portal?.connection.signIn()
    case "signOut": Task { try? await portal?.connection.signOut() }
    default: break
    }
  }

  func webView(
    _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
    decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
  ) {
    guard webView === web, let url = action.request.url else { return decisionHandler(.cancel) }
    let remote = portal?.remote(url)
    let target = remote ?? url
    // Sealed forms require the system browser, including links inside a page.
    if target.isSealedForm {
      if action.targetFrame?.isMainFrame != false, action.navigationType == .linkActivated,
        Origin(target) != nil { onLink(["url": target.absoluteString]) }
      return decisionHandler(.cancel)
    }
    if let portal {
      if portal.connection.origin.accepts(target), target.isPortalBlob {
        // A nil target opens a new window. Subframes never open a sheet.
        if action.targetFrame?.isMainFrame != false, let file = target.nativeBlobLink {
          onLink(["url": file.absoluteString])
        }
        return decisionHandler(.cancel)
      }
      if let remote, remote.isDocumentExport {
        if action.targetFrame?.isMainFrame != false, action.navigationType == .linkActivated {
          export(action.request, from: portal)
        }
        return decisionHandler(.cancel)
      }
    }
    let allowed = portal == nil ? Origin(url) != nil : remote != nil
    let link = action.navigationType == .linkActivated
    let resource =
      remote?.path.range(
        of: "^/(d/|tasks/[0-9]+|tunnel/auth)", options: .regularExpression) != nil
    if !allowed || action.targetFrame == nil || (link && resource) {
      if link || action.targetFrame == nil {
        if Origin(target) != nil || ["mailto", "tel", "sms"].contains(target.scheme ?? "") {
          onLink(["url": target.absoluteString])
        }
      }
      return decisionHandler(.cancel)
    }
    if action.targetFrame?.isMainFrame == true {
      pending = action.request.httpMethod == "GET" ? url : nil
    }
    decisionHandler(.allow)
  }

  func webView(
    _ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse,
    decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void
  ) {
    if portal != nil, let response = navigationResponse.response as? HTTPURLResponse,
      response.url?.isPortalBlob == true || response.isAttachment
    {
      return decisionHandler(.cancel)
    }
    decisionHandler(.allow)
  }

  private func export(_ request: URLRequest, from portal: Portal) {
    Task { [weak self] in
      do {
        let file = try await portal.download(request)
        guard let self, self.portal === portal,
          let presenter = appContext?.utilities?.currentViewController()
        else { return }
        presenter.present(UIDocumentPickerViewController(forExporting: [file]), animated: true)
      } catch {
        guard let self, self.portal === portal else { return }
        if (error as? URLError)?.code == .userAuthenticationRequired {
          portal.failed?()
        } else {
          let alert = UIAlertController(
            title: "Could not download file", message: nil, preferredStyle: .alert)
          alert.addAction(UIAlertAction(title: "OK", style: .default))
          appContext?.utilities?.currentViewController()?.present(alert, animated: true)
        }
      }
    }
  }

  private func report() {
    guard let web, let url = web.url,
      let actual = portal?.remote(url) ?? (portal == nil ? url : nil),
      Origin(actual) != nil, portal == nil || !actual.isPortalBlob,
      actual.path != "/__axe_tunnel_auth"
    else { return }
    last = actual
    onChange(["url": actual.absoluteString, "back": web.canGoBack, "forward": web.canGoForward])
  }
  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    guard webView === web else { return }
    pending = nil
    report()
  }
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { releasePage() }
  func webView(
    _ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
    withError error: Error
  ) {
    if webView === web, (error as NSError).code != NSURLErrorCancelled { onChange(["error": true]) }
  }
}

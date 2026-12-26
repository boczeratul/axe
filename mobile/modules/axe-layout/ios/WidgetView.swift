import CryptoKit
import ExpoModulesCore
import WebKit

public class AxeWidgetModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AxeWidget")
    AsyncFunction("bundle") { (id: String, hash: String, limit: Int) async throws -> String in
      guard hash.count == 64, hash.allSatisfy({ $0.isHexDigit }) else { throw URLError(.badURL) }
      let connection = try await Connection.active(id)
      let request = try await connection.api("blobs/" + hash)
      let (bytes, response) = try await connection.network.bytes(for: request)
      guard (response as? HTTPURLResponse)?.statusCode == 200,
        response.expectedContentLength <= limit
      else { throw URLError(.badServerResponse) }
      var data = Data()
      for try await byte in bytes {
        guard data.count < limit else { throw URLError(.dataLengthExceedsMaximum) }
        data.append(byte)
      }
      guard SHA256.hash(data: data).map({ String(format: "%02x", $0) }).joined() == hash,
        let source = String(data: data, encoding: .utf8)
      else { throw URLError(.cannotDecodeContentData) }
      _ = try await Connection.active(id)
      return source
    }
    View(WidgetView.self) {
      Events("onMessage", "onFailure", "onTheme")
      Prop("assets") { (view: WidgetView, assets: [String: String]) in view.start(assets) }
      AsyncFunction("send") { (view: WidgetView, value: String) in view.send(value) }
    }
  }
}

// WebKit retains both handlers. Neither should own the view.
private final class Endpoint: NSObject, WKURLSchemeHandler, WKScriptMessageHandler {
  weak var owner: WidgetView?
  let policy: String
  init(_ policy: String) { self.policy = policy }

  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    guard task.request.url == WidgetPolicy.page else {
      task.didFailWithError(URLError(.unsupportedURL))
      return
    }
    let headers = [
      "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": policy,
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    ]
    task.didReceive(
      HTTPURLResponse(
        url: WidgetPolicy.page, statusCode: 200,
        httpVersion: nil, headerFields: headers)!)
    task.didReceive(
      Data(
        """
        <!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
        <body style="margin:0"><div id="root"></div>
        """.utf8))
    task.didFinish()
  }
  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
  func userContentController(
    _ controller: WKUserContentController, didReceive message: WKScriptMessage
  ) {
    guard message.frameInfo.isMainFrame, message.frameInfo.request.url == WidgetPolicy.page,
      let text = message.body as? String, text.utf8.count <= 65536
    else { return }
    owner?.onMessage(["text": text])
  }
}

final class WidgetView: ExpoView, WKNavigationDelegate, WKUIDelegate {
  let onMessage = EventDispatcher()
  let onFailure = EventDispatcher()
  let onTheme = EventDispatcher()
  private var appearance: UIUserInterfaceStyle?

  private func reportTheme() {
    let value = traitCollection.userInterfaceStyle
    guard value != .unspecified, value != appearance else { return }
    appearance = value
    onTheme(["dark": value == .dark])
  }

  override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
    super.traitCollectionDidChange(previousTraitCollection)
    reportTheme()
  }
  private var web: WKWebView?
  private var initial = true
  private var started = false

  func start(_ assets: [String: String]) {
    guard !started, let policy = assets["policy"], !policy.isEmpty,
      let script = assets["bootstrap"], let css = assets["css"]
    else { return }
    started = true
    let config = WKWebViewConfiguration()
    let endpoint = Endpoint(policy)
    endpoint.owner = self
    config.setURLSchemeHandler(endpoint, forURLScheme: "axe-widget")
    config.userContentController.add(endpoint, name: "widget")
    WidgetPolicy.install(config) { [weak self] installed in
      guard let self else { return }
      guard installed else {
        self.onFailure([:])
        return
      }
      let bridge = """
        if (typeof RTCPeerConnection !== 'undefined' || typeof webkitRTCPeerConnection !== 'undefined'
            || typeof Worker !== 'undefined' || typeof SharedWorker !== 'undefined'
            || typeof WebTransport !== 'undefined') throw Error('Widget isolation unavailable');
        const style = document.createElement('style');
        style.textContent = \(String(decoding: try! JSONEncoder().encode(css), as: UTF8.self));
        document.head.appendChild(style);
        \(script)
        const channel = new MessageChannel();
        channel.port1.onmessage = e => window.webkit.messageHandlers.widget.postMessage(JSON.stringify(e.data));
        window.deliver = raw => channel.port1.postMessage(JSON.parse(raw));
        window.postMessage({type:'__axe_widget_port__'}, '*', [channel.port2]);
        """
      config.userContentController.addUserScript(
        WKUserScript(
          source: bridge, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
      let page = WKWebView(frame: self.bounds, configuration: config)
      page.navigationDelegate = self
      page.uiDelegate = self
      page.allowsLinkPreview = false
      self.web = page
      self.addSubview(page)
      page.load(URLRequest(url: WidgetPolicy.page))
    }
  }

  func send(_ value: String) {
    web?.callAsyncJavaScript("window.deliver(raw)", arguments: ["raw": value], in: nil, in: .page) {
      _ in
    }
  }
  override func layoutSubviews() {
    super.layoutSubviews()
    web?.frame = bounds
    reportTheme()
  }
  func webView(
    _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
    decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
  ) {
    let allow =
      initial && action.targetFrame?.isMainFrame == true && action.request.url == WidgetPolicy.page
      && !action.shouldPerformDownload
    initial = false
    decisionHandler(allow ? .allow : .cancel)
  }
  func webView(
    _ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
    initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
    decisionHandler: @escaping (WKPermissionDecision) -> Void
  ) { decisionHandler(.deny) }
  func webView(
    _ webView: WKWebView, requestDeviceOrientationAndMotionPermissionFor origin: WKSecurityOrigin,
    initiatedByFrame frame: WKFrameInfo, decisionHandler: @escaping (WKPermissionDecision) -> Void
  ) {
    decisionHandler(.deny)
  }
  func webView(
    _ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
    withError error: Error
  ) { onFailure([:]) }
  func webView(
    _ webView: WKWebView, didFail navigation: WKNavigation!,
    withError error: Error
  ) { onFailure([:]) }
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { onFailure([:]) }
}

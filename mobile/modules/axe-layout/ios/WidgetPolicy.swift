import WebKit

@MainActor
enum WidgetPolicy {
  static let page = URL(string: "axe-widget://sandbox/index.html")!

  // Block network schemes without blocking the private document or blob modules.
  static func install(_ config: WKWebViewConfiguration, completion: @escaping (Bool) -> Void) {
    config.websiteDataStore = .nonPersistent()
    config.preferences.javaScriptCanOpenWindowsAutomatically = false
    let lock = """
      for (const k of ['RTCPeerConnection','webkitRTCPeerConnection','RTCIceTransport',
          'Worker','SharedWorker','WebTransport'])
          Object.defineProperty(globalThis,k,{value:undefined,configurable:false,writable:false});
      for (const k of ['geolocation','mediaDevices','serviceWorker','credentials',
          'bluetooth','usb','serial','hid','xr','share','clipboard'])
          Object.defineProperty(Navigator.prototype,k,{value:undefined,configurable:false,writable:false});
      """
    // Document-start scripts don't run in workers. Prevent their creation.
    config.userContentController.addUserScript(
      WKUserScript(
        source: lock, injectionTime: .atDocumentStart, forMainFrameOnly: false))
    let rules = """
      [{"trigger":{"url-filter":"^https?:"},"action":{"type":"block"}},
       {"trigger":{"url-filter":"^wss?:"},"action":{"type":"block"}}]
      """
    WKContentRuleListStore.default().compileContentRuleList(
      forIdentifier: "axe-widget-deny", encodedContentRuleList: rules
    ) { list, _ in
      guard let list else {
        completion(false)
        return
      }
      config.userContentController.add(list)
      completion(true)
    }
  }
}

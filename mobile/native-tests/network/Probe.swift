import UIKit
import WebKit

@main
class Probe: UIResponder, UIApplicationDelegate {
  func application(
    _ application: UIApplication, configurationForConnecting session: UISceneSession,
    options: UIScene.ConnectionOptions
  ) -> UISceneConfiguration {
    let config = UISceneConfiguration(name: nil, sessionRole: session.role)
    config.delegateClass = Scene.self
    return config
  }
}

class Scene: UIResponder, UIWindowSceneDelegate, WKNavigationDelegate, WKUIDelegate,
  WKURLSchemeHandler
{
  var window: UIWindow?
  let page = URL(string: "axe-widget://sandbox/index.html")!
  let mode = ProcessInfo.processInfo.arguments.last!
  var initial = true

  func scene(
    _ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions
  ) {
    let w = UIWindow(windowScene: scene as! UIWindowScene)
    window = w
    w.rootViewController = UIViewController()
    w.makeKeyAndVisible()
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    config.setURLSchemeHandler(self, forURLScheme: "axe-widget")
    let control = mode == "control"
    config.preferences.javaScriptCanOpenWindowsAutomatically = control
    func start() {
      let web = WKWebView(frame: w.bounds, configuration: config)
      web.navigationDelegate = self
      web.uiDelegate = self
      w.rootViewController!.view.addSubview(web)
      web.load(URLRequest(url: page))
    }
    if control {
      start()
    } else {
      WidgetPolicy.install(config) { installed in
        precondition(installed)
        start()
      }
    }

  }

  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    let csp = try! String(
      contentsOf: Bundle.main.url(forResource: "policy", withExtension: "txt")!, encoding: .utf8)
    let headers = mode == "full" ? ["Content-Security-Policy": csp] : [:]
    task.didReceive(
      HTTPURLResponse(
        url: page, statusCode: 200, httpVersion: nil,
        headerFields: headers.merging(["Content-Type": "text/html"]) { a, _ in a })!)
    task.didReceive(Data("<!doctype html><body>Probe</body>".utf8))
    task.didFinish()
  }
  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
  func webView(
    _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
    decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
  ) {
    let allow = initial && action.targetFrame?.isMainFrame == true && action.request.url == page
    initial = false
    decisionHandler(allow || mode == "control" ? .allow : .cancel)
  }
  func webView(
    _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
    for action: WKNavigationAction, windowFeatures: WKWindowFeatures
  ) -> WKWebView? {
    guard mode == "control" else { return nil }
    let popup = WKWebView(frame: webView.bounds, configuration: configuration)
    webView.addSubview(popup)
    return popup
  }
  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    guard webView.url == page else { return }
    let source = try! String(
      contentsOf: Bundle.main.url(forResource: "probe", withExtension: "js")!, encoding: .utf8)
    webView.evaluateJavaScript(source.replacingOccurrences(of: "MODE", with: mode)) {
      result, error in
      print("probe", result ?? String(describing: error))
      fflush(stdout)
    }
  }
}

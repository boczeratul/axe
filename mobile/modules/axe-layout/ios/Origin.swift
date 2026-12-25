import Foundation

struct Origin: Equatable {
  let scheme: String
  let host: String
  let port: Int

  init?(_ url: URL) {
    guard let scheme = url.scheme?.lowercased(), ["http", "https"].contains(scheme),
      let host = url.host?.lowercased(), !host.isEmpty,
      url.user == nil, url.password == nil
    else { return nil }
    self.scheme = scheme
    self.host = host
    port = url.port ?? (scheme == "https" ? 443 : 80)
  }

  func accepts(_ url: URL) -> Bool { self == Origin(url) }
}

// The app never follows redirects with an authenticated request. Tunnel
// handoffs consume Location separately, in the ordinary browser.
final class DirectOnly: NSObject, URLSessionTaskDelegate {
  func urlSession(
    _ session: URLSession, task: URLSessionTask,
    willPerformHTTPRedirection response: HTTPURLResponse,
    newRequest request: URLRequest,
    completionHandler: @escaping (URLRequest?) -> Void
  ) {
    completionHandler(nil)
  }
}

struct SignInPolicy {
  enum Action { case useCookie, mint, prompt }
  var signedOut = false
  var recovered = false

  mutating func action(hasCookie: Bool, expired: Bool = false) -> Action {
    if signedOut { return .prompt }
    if expired {
      if recovered {
        signedOut = true
        return .prompt
      }
      recovered = true
    }
    return hasCookie && !expired ? .useCookie : .mint
  }
}

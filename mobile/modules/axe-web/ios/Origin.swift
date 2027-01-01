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

  func sessionCookie(_ response: HTTPURLResponse) -> String? {
    guard response.statusCode == 200, let url = response.url, accepts(url),
      let raw = response.value(forHTTPHeaderField: "Set-Cookie"),
      let cookie = HTTPCookie.cookies(withResponseHeaderFields: ["Set-Cookie": raw], for: url).first,
      ["axe_read", "__Host-axe_read"].contains(cookie.name), cookie.isHTTPOnly,
      cookie.domain.lowercased() == host, cookie.path == "/", !cookie.value.isEmpty,
      !cookie.isSecure || scheme == "https",
      cookie.name != "__Host-axe_read" || cookie.isSecure
    else { return nil }
    return cookie.name + "=" + cookie.value
  }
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

extension URL {
  var isSealedForm: Bool {
    let parts = path.split(separator: "/")
    return parts.first == "form" || parts.first == "forms" || parts.last == "form" && hasDirectoryPath
  }

  // The server drops empty path segments and decodes each segment. Match
  // those routes for navigations only. Fetches and media still need the bytes.
  var isPortalBlob: Bool {
    let parts = path.split(separator: "/")
    return (parts.count >= 2 && parts[0] == "b")
      || (parts.count >= 3 && parts[0] == "api" && parts[1] == "blobs")
  }

  // Send the router a canonical path even for encoded segments and repeated
  // slashes. Invalid file links must not fall back to another portal page.
  var nativeBlobLink: URL? {
    let route = "/" + path.split(separator: "/").joined(separator: "/")
    guard
      route.range(
        of: "^/(b|api/blobs)/[a-fA-F0-9]{64}(/[^/]+)?$", options: .regularExpression
      ) != nil
    else { return nil }
    var parts = URLComponents(url: self, resolvingAgainstBaseURL: false)
    parts?.path = route
    return parts?.url
  }

  var isDocumentExport: Bool {
    path == "/api/docs/file"
      && URLComponents(url: self, resolvingAgainstBaseURL: false)?.queryItems?
        .contains(URLQueryItem(name: "download", value: "1")) == true
  }
}

extension URLRequest {
  // Never invent an Origin for a request that lacks one or upgrade an opaque caller.
  mutating func prepareForPortal(server: URL) -> Bool {
    for field in ["Authorization", "Cookie", "Referer"] {
      setValue(nil, forHTTPHeaderField: field)
    }
    guard let origin = value(forHTTPHeaderField: "Origin") else {
      return httpMethod == "GET" || httpMethod == "HEAD"
    }
    guard var parts = URLComponents(url: server, resolvingAgainstBaseURL: false) else {
      return false
    }
    parts.path = ""
    let remote = parts.string
    parts.scheme = "axe-portal"
    guard origin == parts.string else { return false }
    setValue(remote, forHTTPHeaderField: "Origin")
    return true
  }
}

extension HTTPURLResponse {
  var portalHeaders: [String: String] {
    // URLSession owns transport headers and the session stays in native code.
    var fields = [
      "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
      "Content-Type": value(forHTTPHeaderField: "Content-Type") ?? "application/octet-stream",
    ]
    for name in [
      "Content-Security-Policy", "Content-Disposition", "Content-Length",
      "Content-Range", "Accept-Ranges",
    ] {
      fields[name] = value(forHTTPHeaderField: name)
    }
    return fields
  }

  var isAttachment: Bool {
    value(forHTTPHeaderField: "Content-Disposition")?.split(separator: ";").first?
      .trimmingCharacters(in: .whitespaces).lowercased() == "attachment"
  }
}

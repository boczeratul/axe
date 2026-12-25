import WebKit

// HTTP cookies have no port boundary. Keep the portal session completely
// outside WebKit. Only this private scheme can use it, and only on one origin.
@MainActor
final class Portal: NSObject, WKURLSchemeHandler {
  let connection: Connection
  var failed: (() -> Void)?
  private var jobs: [ObjectIdentifier: Task<Void, Never>] = [:]

  init(_ connection: Connection) { self.connection = connection }

  func local(_ url: URL) -> URL? {
    guard connection.origin.accepts(url) else { return nil }
    var parts = URLComponents(url: url, resolvingAgainstBaseURL: false)
    parts?.scheme = "axe-portal"
    return parts?.url
  }

  func remote(_ url: URL) -> URL? {
    guard url.scheme == "axe-portal" else { return nil }
    var parts = URLComponents(url: url, resolvingAgainstBaseURL: false)
    parts?.scheme = connection.origin.scheme
    guard let target = parts?.url, connection.origin.accepts(target) else { return nil }
    return target
  }

  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
    jobs.removeValue(forKey: ObjectIdentifier(task))?.cancel()
  }

  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    let id = ObjectIdentifier(task)
    jobs[id] = Task {
      defer { jobs[id] = nil }
      do {
        guard let url = task.request.url, let target = remote(url) else { throw URLError(.badURL) }
        if target.path == "/api/session-end", task.request.httpMethod == "POST" {
          try await connection.signOut()
          throw URLError(.userAuthenticationRequired)
        }
        var request = task.request
        request.url = target
        request.setValue(nil, forHTTPHeaderField: "Authorization")
        request.setValue(nil, forHTTPHeaderField: "Referer")
        request.setValue(connection.base.absoluteString, forHTTPHeaderField: "Origin")
        var cookie = try await connection.session()
        while !Task.isCancelled {
          request.setValue(cookie, forHTTPHeaderField: "Cookie")
          let (bytes, response) = try await connection.network.bytes(for: request)
          guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
          let status = http.statusCode
          if status == 401
            || (300..<400).contains(status)
              && http.value(forHTTPHeaderField: "Location")?.hasPrefix("/login") == true
          {
            bytes.task.cancel()
            cookie = try await connection.session(expired: cookie)
            continue
          }
          guard !(300..<400).contains(status), !Task.isCancelled else {
            bytes.task.cancel()
            throw URLError(.redirectToNonExistentLocation)
          }
          let type = http.value(forHTTPHeaderField: "Content-Type") ?? "application/octet-stream"
          let fields = [
            "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
          ]
          guard
            let local = HTTPURLResponse(
              url: url, statusCode: status, httpVersion: nil, headerFields: fields)
          else { throw URLError(.badServerResponse) }
          task.didReceive(local)
          var chunk = Data()
          let stream = type.hasPrefix("text/event-stream")
          for try await byte in bytes {
            try Task.checkCancellation()
            chunk.append(byte)
            if chunk.count >= 65536 || (stream && byte == 10) {
              task.didReceive(chunk)
              chunk.removeAll(keepingCapacity: true)
            }
          }
          try Task.checkCancellation()
          if !chunk.isEmpty { task.didReceive(chunk) }
          task.didFinish()
          return
        }
      } catch {
        if !Task.isCancelled {
          task.didFailWithError(error)
          if (error as? URLError)?.code == .userAuthenticationRequired { failed?() }
        }
      }
    }
  }
}

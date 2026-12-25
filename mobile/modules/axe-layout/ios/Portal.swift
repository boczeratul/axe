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
          // Only the change feed is unbounded. Avoid passing every byte of
          // each JavaScript bundle through a MainActor suspension point.
          let response: URLResponse
          var stream: URLSession.AsyncBytes?
          var data: Data?
          if target.path == "/api/stream" {
            (stream, response) = try await connection.network.bytes(for: request)
          } else {
            (data, response) = try await connection.network.data(for: request)
          }
          try Task.checkCancellation()
          guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
          let status = http.statusCode
          let missing =
            target.path == "/api/session"
            && data.flatMap {
              (try? JSONSerialization.jsonObject(with: $0) as? [String: Any])?["read"] as? Bool
            } == false
          if status == 401 || missing
            || (300..<400).contains(status)
              && http.value(forHTTPHeaderField: "Location")?.hasPrefix("/login") == true
          {
            stream?.task.cancel()
            cookie = try await connection.session(expired: cookie)
            continue
          }
          guard !(300..<400).contains(status), !Task.isCancelled else {
            stream?.task.cancel()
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
          if let data {
            if !data.isEmpty { task.didReceive(data) }
            task.didFinish()
            return
          }
          guard let bytes = stream else { throw URLError(.badServerResponse) }
          var chunk = Data()
          for try await byte in bytes {
            try Task.checkCancellation()
            chunk.append(byte)
            if chunk.count >= 65536 || byte == 10 {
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

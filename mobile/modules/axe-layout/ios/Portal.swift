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

  private func load(_ original: URLRequest) async throws
    -> (HTTPURLResponse, Data?, URLSession.AsyncBytes?)
  {
    guard let url = original.url, let target = remote(url) else { throw URLError(.badURL) }
    var request = original
    request.url = target
    let trusted = request.prepareForPortal(server: connection.base)
    if trusted, target.path == "/api/session-end", original.httpMethod == "POST" {
      try await connection.signOut()
      throw URLError(.userAuthenticationRequired)
    }
    // A foreign or opaque request keeps its Origin and gets no session.
    var cookie = trusted ? try await connection.session() : nil
    while true {
      try Task.checkCancellation()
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
      if let expired = cookie,
        status == 401 || missing
          || (300..<400).contains(status)
            && http.value(forHTTPHeaderField: "Location")?.hasPrefix("/login") == true
      {
        stream?.task.cancel()
        cookie = try await connection.session(expired: expired)
        continue
      }
      guard !(300..<400).contains(status), !Task.isCancelled else {
        stream?.task.cancel()
        throw URLError(.redirectToNonExistentLocation)
      }
      return (http, data, stream)
    }
  }

  // Document exports use the same session and redirect policy as a page.
  // Only give the document picker a local copy of a successful attachment.
  func download(_ request: URLRequest) async throws -> URL {
    guard request.httpMethod == "GET", request.url?.isDocumentExport == true else {
      throw URLError(.badURL)
    }
    let (http, data, _) = try await load(request)
    guard http.statusCode == 200, http.isAttachment, let data,
      let name = http.suggestedFilename, !name.isEmpty, name != ".", name != "..",
      !name.contains("/"), !name.contains("\\"),
      connection === Connection.current, let profile = connection.identity["id"]
    else { throw URLError(.badServerResponse) }
    let folder = URL.cachesDirectory.appendingPathComponent(profile)
      .appendingPathComponent(UUID().uuidString)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let file = folder.appendingPathComponent(name)
    try data.write(to: file, options: .atomic)
    return file
  }

  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
    jobs.removeValue(forKey: ObjectIdentifier(task))?.cancel()
  }

  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    let id = ObjectIdentifier(task)
    jobs[id] = Task {
      defer { jobs[id] = nil }
      do {
        guard let url = task.request.url else { throw URLError(.badURL) }
        let (http, data, stream) = try await load(task.request)
        try Task.checkCancellation()
        guard
          let local = HTTPURLResponse(
            url: url, statusCode: http.statusCode, httpVersion: nil,
            headerFields: http.portalHeaders)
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
      } catch {
        if !Task.isCancelled {
          task.didFailWithError(error)
          if (error as? URLError)?.code == .userAuthenticationRequired { failed?() }
        }
      }
    }
  }
}

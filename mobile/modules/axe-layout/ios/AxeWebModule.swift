import ExpoModulesCore
import Foundation

public class AxeWebModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AxeWeb")

    AsyncFunction("restore") { () async throws -> [String: String]? in
      try await Connection.restore()
    }
    AsyncFunction("connect") {
      (server: String, key: String, id: String, check: Bool) async throws -> Int in
      try await Connection.connect(server, key, id, check: check)
    }
    AsyncFunction("disconnect") { (id: String) async throws in
      try await Connection.active(id).disconnect()
    }
    AsyncFunction("tunnel") { (id: String, tunnel: String, next: String) async throws -> String in
      try await Connection.active(id).tunnel(tunnel, next: next)
    }
    AsyncFunction("request") {
      (id: String, path: String, method: String, body: Data?, mime: String?) async throws
        -> [String: Any] in
      let connection = try await Connection.active(id)
      var request = try await connection.api(path)
      request.httpMethod = method
      request.httpBody = body
      if body != nil {
        request.setValue(mime ?? "application/json", forHTTPHeaderField: "Content-Type")
      }
      request.timeoutInterval = mime == nil ? 20 : 90
      let (data, response) = try await connection.network.data(for: request)
      return [
        "status": (response as? HTTPURLResponse)?.statusCode ?? 0,
        "body": String(decoding: data, as: UTF8.self),
      ]
    }
    AsyncFunction("file") {
      (id: String, hash: String, name: String) async throws -> [String: String] in
      guard hash.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil else {
        throw URLError(.badURL)
      }
      let connection = try await Connection.active(id)
      let request = try await connection.api("blobs/" + hash)
      let (location, response) = try await connection.network.download(for: request)
      guard (response as? HTTPURLResponse)?.statusCode == 200 else {
        throw URLError(.badServerResponse)
      }
      let limit = 32 * 1024 * 1024
      guard let size = try location.resourceValues(forKeys: [.fileSizeKey]).fileSize, size <= limit
      else {
        return ["error": "File exceeds the 32 MB preview limit."]
      }
      let folder = URL.cachesDirectory.appendingPathComponent(id).appendingPathComponent(hash)
      try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      let safe = name.replacingOccurrences(
        of: "[^a-zA-Z0-9._-]", with: "_", options: .regularExpression)
      let target = folder.appendingPathComponent("file-" + String(safe.suffix(100)))
      _ = try await Connection.active(id)
      if !FileManager.default.fileExists(atPath: target.path) {
        try FileManager.default.copyItem(at: location, to: target)
      }
      return ["uri": target.absoluteString, "mime": response.mimeType ?? "", "size": String(size)]
    }

    AsyncFunction("openSocket") { (id: String, after: Int?) async throws in
      try await Connection.active(id).openSocket(after)
    }
    AsyncFunction("receive") { (id: String) async throws -> [String: String] in
      guard let socket = try await Connection.active(id).socket else { throw URLError(.cancelled) }
      do {
        switch try await socket.receive() {
        case .string(let text): return ["text": text]
        case .data(let data): return ["text": String(decoding: data, as: UTF8.self)]
        @unknown default: return [:]
        }
      } catch { return ["code": String(socket.closeCode.rawValue)] }
    }
    AsyncFunction("ping") { (id: String) async throws in
      try await Connection.active(id).socket?.sendPing { _ in }
    }
    AsyncFunction("closeSocket") { (id: String) async throws in
      try await Connection.active(id).closeSocket()
    }

    View(BrowserView.self) {
      Events("onChange", "onLink")
      Prop("source") { (view: BrowserView, source: [String: String]) in view.source = source }
      AsyncFunction("command") { (view: BrowserView, action: String) in view.command(action) }
    }
  }
}

extension Connection {
  func openSocket(_ after: Int?) throws {
    closeSocket()
    var request = try api("chat/ws" + (after.map { "?after=\($0)" } ?? ""))
    var url = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)!
    url.scheme = origin.scheme == "https" ? "wss" : "ws"
    request.url = url.url
    socket = network.webSocketTask(with: request)
    socket?.resume()
  }

  func closeSocket() {
    socket?.cancel(with: .goingAway, reason: nil)
    socket = nil
  }
}

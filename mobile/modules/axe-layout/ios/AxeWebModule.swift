import ExpoModulesCore
import Foundation
import UIKit

public class AxeWebModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AxeWeb")

    AsyncFunction("restore") { () async throws -> [String: String]? in
      try await Connection.restore()
    }
    AsyncFunction("pair") { (server: String, code: String, id: String) async throws -> Int in
      try await Connection.pair(server, code, id)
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
      let location: URL
      let response: URLResponse
      do {
        (location, response) = try await connection.network.download(for: request)
      } catch let error as URLError {
        return ["error": error.localizedDescription]
      }
      if let http = response as? HTTPURLResponse, http.statusCode != 200 {
        return ["error": "Download failed (HTTP \(http.statusCode))."]
      }
      let limit = 32 * 1024 * 1024
      guard let size = try location.resourceValues(forKeys: [.fileSizeKey]).fileSize, size <= limit
      else {
        return ["error": "File exceeds the 32 MB preview limit."]
      }
      let folder = URL.cachesDirectory.appendingPathComponent(id).appendingPathComponent(hash)
      try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      let safe = name.replacingOccurrences(
        of: #"[^\p{L}\p{N}._ -]"#, with: "_", options: .regularExpression)
      // Preserve the extension and leave room for the prefix even with four-byte scalars.
      let suffix = String(safe.unicodeScalars.suffix(60))
      let target = folder.appendingPathComponent("file-" + suffix)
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
    let stream = includeTopics ? "chat/ws?topics=1" : "chat/ws?topics=0"
    var request = try api(stream + (after.map { "&after=\($0)" } ?? ""))
    var url = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)!
    url.scheme = origin.scheme == "https" ? "wss" : "ws"
    request.url = url.url
    socket = network.webSocketTask(with: request)
    socket?.resume()
  }

  func closeSocket() {
    // A chat-only key can lack stats.read. Retry the ordinary chat stream.
    if (socket?.response as? HTTPURLResponse)?.statusCode == 403 { includeTopics = false }
    socket?.cancel(with: .goingAway, reason: nil)
    socket = nil
  }
}

// No text-change event or value prop. Only the connection result crosses
// the React Native boundary.
public class AxeKeyModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AxeKey")
    View(KeyField.self) {
      AsyncFunction("connect") { (view: KeyField, server: String, id: String) async throws -> Int in
        try await view.connect(server, id)
      }
    }
  }
}

final class KeyField: ExpoView {
  private let field = UITextField()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    field.isSecureTextEntry = true
    field.textContentType = .oneTimeCode
    field.autocorrectionType = .no
    field.autocapitalizationType = .none
    field.font = .preferredFont(forTextStyle: .body)
    field.adjustsFontForContentSizeCategory = true
    field.accessibilityIdentifier = "key"
    field.accessibilityLabel = "API key"
    field.placeholder = "API key"
    addSubview(field)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    field.frame = bounds.insetBy(dx: 14, dy: 0)
  }

  func connect(_ server: String, _ id: String) async throws -> Int {
    let key = (field.text ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    guard !key.isEmpty else { return 0 }
    let result = try await Connection.connect(server, key, id)
    if result == 200 { field.text = nil }
    return result
  }
}

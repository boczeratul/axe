import Foundation
import Security

// A single Keychain item binds the read session to the credential that
// created it. Losing the app process must not orphan a session on disconnect.
private struct Profile: Codable {
  let server: String
  let key: String
  let id: String
  var cookie: String?
  var signedOut = false

  static let query: [String: Any] = [
    kSecClass as String: kSecClassGenericPassword,
    kSecAttrService as String: "io.axe-os.mobile",
    kSecAttrAccount as String: "connection",
  ]

  static func read() throws -> Profile? {
    var result: CFTypeRef?
    var request = query
    request[kSecReturnData as String] = true
    let code = SecItemCopyMatching(request as CFDictionary, &result)
    if code == errSecItemNotFound { return nil }
    guard code == errSecSuccess, let data = result as? Data else { throw URLError(.cannotOpenFile) }
    return try JSONDecoder().decode(Profile.self, from: data)
  }

  func save() throws {
    let values: [String: Any] = [
      kSecValueData as String: try JSONEncoder().encode(self),
      kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
    ]
    var code = SecItemUpdate(Self.query as CFDictionary, values as CFDictionary)
    if code == errSecItemNotFound {
      code = SecItemAdd(Self.query.merging(values) { _, new in new } as CFDictionary, nil)
    }
    guard code == errSecSuccess else { throw URLError(.cannotWriteToFile) }
  }
}

@MainActor
final class Connection {
  static private(set) var current: Connection?
  private var profile: Profile
  private var policy: SignInPolicy
  let origin: Origin
  let base: URL
  let network: URLSession
  var socket: URLSessionWebSocketTask?
  var includeTopics = true
  private var mint: Task<String, Error>?
  private var generation = 0
  var identity: [String: String] { ["server": profile.server, "id": profile.id] }
  static let changed = Notification.Name("AxePortalSessionChanged")

  private static func directSession() -> URLSession {
    let config = URLSessionConfiguration.ephemeral
    config.httpCookieStorage = nil
    config.urlCredentialStorage = nil
    config.urlCache = nil
    config.timeoutIntervalForRequest = 20
    return URLSession(configuration: config, delegate: DirectOnly(), delegateQueue: nil)
  }

  private init(_ profile: Profile) throws {
    guard let url = URL(string: profile.server), let origin = Origin(url),
      profile.id.hasPrefix("axe.drafts."), !profile.id.contains("/"), !profile.key.isEmpty
    else { throw URLError(.badURL) }
    self.profile = profile
    self.origin = origin
    self.base = url
    self.policy = SignInPolicy(signedOut: profile.signedOut)
    network = Self.directSession()
  }

  static func restore() throws -> [String: String]? {
    if current == nil, let saved = try Profile.read() { current = try Connection(saved) }
    // The previous iOS app saved this one item using Expo SecureStore's
    // default non-biometric service. Migrate it without exporting the key.
    let account = Data("axe.profile".utf8)
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: "app:no-auth",
      kSecAttrAccount as String: account,
      kSecAttrGeneric as String: account,
    ]
    var result: CFTypeRef?
    var read = query
    read[kSecReturnData as String] = true
    let code = SecItemCopyMatching(read as CFDictionary, &result)
    if code == errSecItemNotFound { return current?.identity }
    guard code == errSecSuccess, let data = result as? Data else { throw URLError(.cannotOpenFile) }
    if current == nil {
      struct Legacy: Decodable { let server, key, drafts: String }
      let old = try JSONDecoder().decode(Legacy.self, from: data)
      let next = try Connection(Profile(server: old.server, key: old.key, id: old.drafts))
      try next.profile.save()
      current = next
    }
    guard SecItemDelete(query as CFDictionary) == errSecSuccess else {
      throw URLError(.cannotWriteToFile)
    }
    return current?.identity
  }

  static func pair(_ server: String, _ code: String, _ id: String) async throws -> Int {
    guard let base = URL(string: server), let origin = Origin(base),
      let url = URL(string: server + "/api/tokens/pairing/redeem"), origin.accepts(url)
    else { throw URLError(.badURL) }
    let session = directSession()
    defer { session.invalidateAndCancel() }
    var request = URLRequest(url: url)
    request.httpMethod = "POST"
    request.httpBody = try JSONEncoder().encode(["code": code, "label": "Axe iOS"])
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.setValue("2", forHTTPHeaderField: "x-axe-protocol")
    let (data, response) = try await session.data(for: request)
    guard let status = (response as? HTTPURLResponse)?.statusCode, (200..<300).contains(status),
      let json = try JSONSerialization.jsonObject(with: data) as? [String: Any],
      let key = json["secret"] as? String
    else { return 400 }
    return try await connect(server, key, id)
  }

  static func connect(_ server: String, _ key: String, _ id: String) async throws -> Int {
    let next = try Connection(Profile(server: server, key: key, id: id))
    let request = try next.api("chats")
    let (data, response) = try await next.network.data(for: request)
    guard let status = (response as? HTTPURLResponse)?.statusCode else {
      throw URLError(.badServerResponse)
    }
    if status != 200 {
      next.network.invalidateAndCancel()
      return status
    }
    guard let payload = try JSONSerialization.jsonObject(with: data) as? [String: Any],
      payload["chats"] is [Any]
    else {
      next.network.invalidateAndCancel()
      throw URLError(.badServerResponse)
    }
    if let previous = current { try await previous.disconnect() }
    try next.profile.save()
    current = next
    return 200
  }

  static func active(_ id: String) throws -> Connection {
    guard let c = current, c.profile.id == id else { throw URLError(.cancelled) }
    return c
  }

  func api(_ path: String) throws -> URLRequest {
    guard let url = URL(string: profile.server + "/api/" + path),
      origin.accepts(url)
    else { throw URLError(.badURL) }
    var request = URLRequest(url: url)
    request.setValue("Bearer " + profile.key, forHTTPHeaderField: "Authorization")
    request.setValue("2", forHTTPHeaderField: "x-axe-protocol")
    return request
  }

  func tunnel(_ id: String, next: String) async throws -> String {
    var target = URLComponents(url: base, resolvingAgainstBaseURL: false)!
    target.path = "/tunnel/auth"
    target.queryItems = [
      URLQueryItem(name: "tunnel", value: id), URLQueryItem(name: "next", value: next),
    ]
    guard let url = target.url, origin.accepts(url) else { throw URLError(.badURL) }
    var request = URLRequest(url: url)
    request.setValue("Bearer " + profile.key, forHTTPHeaderField: "Authorization")
    let (_, response) = try await network.data(for: request)
    guard let http = response as? HTTPURLResponse, [302, 303].contains(http.statusCode),
      let location = http.value(forHTTPHeaderField: "Location")
    else { throw URLError(.badServerResponse) }
    return location
  }

  private func issue() async throws -> String {
    var request = try api("session")
    request.httpMethod = "POST"
    let (_, response) = try await network.data(for: request)
    guard let http = response as? HTTPURLResponse, http.statusCode == 200,
      let raw = http.value(forHTTPHeaderField: "Set-Cookie"),
      let cookie = HTTPCookie.cookies(
        withResponseHeaderFields: ["Set-Cookie": raw], for: request.url!
      ).first,
      ["axe_read", "__Host-axe_read"].contains(cookie.name), cookie.isHTTPOnly,
      cookie.domain.lowercased() == origin.host, cookie.path == "/", !cookie.value.isEmpty,
      !cookie.isSecure || origin.scheme == "https"
    else { throw URLError(.userAuthenticationRequired) }
    return cookie.name + "=" + cookie.value
  }

  func session(expired: String? = nil) async throws -> String {
    guard self === Self.current else { throw URLError(.cancelled) }
    if let mint { return try await mint.value }
    let refresh = expired != nil && expired == profile.cookie
    switch policy.action(hasCookie: profile.cookie != nil, expired: refresh) {
    case .useCookie: return profile.cookie!
    case .prompt:
      if !profile.signedOut { try await signOut() }
      throw URLError(.userAuthenticationRequired)
    case .mint: break
    }
    let ticket = generation
    let work = Task {
      let cookie = try await issue()
      guard generation == ticket, self === Self.current else {
        await revoke(cookie)
        throw URLError(.cancelled)
      }
      profile.cookie = cookie
      try profile.save()
      return cookie
    }
    mint = work
    defer { if generation == ticket { mint = nil } }
    do { return try await work.value } catch {
      if generation == ticket {
        if (error as? URLError)?.code == .userAuthenticationRequired {
          policy.signedOut = true
          profile.signedOut = true
          try? profile.save()
        }
      }
      throw error
    }
  }

  func signIn() throws {
    policy = SignInPolicy()
    profile.signedOut = false
    profile.cookie = nil
    try profile.save()
    NotificationCenter.default.post(name: Self.changed, object: self)
  }

  private func revoke(_ cookie: String) async {
    let url = base.appendingPathComponent("api/session-end")
    guard origin.accepts(url) else { return }
    var request = URLRequest(url: url, timeoutInterval: 6)
    request.httpMethod = "POST"
    request.setValue(cookie, forHTTPHeaderField: "Cookie")
    _ = try? await network.data(for: request)
  }

  func signOut() async throws {
    generation += 1
    let pending = mint
    mint = nil
    let cookie = profile.cookie
    profile.cookie = nil
    profile.signedOut = true
    policy.signedOut = true
    try profile.save()
    NotificationCenter.default.post(name: Self.changed, object: self)
    if let cookie { await revoke(cookie) }
    _ = await pending?.result
  }

  func disconnect() async throws {
    socket?.cancel()
    try await signOut()
    let status = SecItemDelete(Profile.query as CFDictionary)
    guard status == errSecSuccess || status == errSecItemNotFound else {
      throw URLError(.cannotWriteToFile)
    }
    try? FileManager.default.removeItem(at: URL.cachesDirectory.appendingPathComponent(profile.id))
    Self.current = nil
    network.invalidateAndCancel()
  }
}

import CryptoKit
import Foundation

@MainActor
final class Connection {
  static private(set) var current: Connection?
  private var profile: Profile
  private let key: String
  private var policy: SignInPolicy
  let origin: Origin
  let base: URL
  let network: URLSession
  private var mint: Task<String, Error>?
  private var generation = 0
  var id: String { profile.id }
  static let changed = Notification.Name("AxePortalSessionChanged")

  private static func directSession() -> URLSession {
    let config = URLSessionConfiguration.ephemeral
    config.httpCookieStorage = nil
    config.urlCredentialStorage = nil
    config.urlCache = nil
    config.timeoutIntervalForRequest = 20
    return URLSession(configuration: config, delegate: DirectOnly(), delegateQueue: nil)
  }

  private init(_ profile: Profile, key: String) throws {
    guard let url = URL(string: profile.server), let origin = Origin(url),
      profile.id.hasPrefix("axe.drafts."), !profile.id.contains("/")
    else { throw URLError(.badURL) }
    self.key = key
    self.profile = profile
    self.origin = origin
    self.base = url
    self.policy = SignInPolicy(signedOut: profile.signedOut)
    network = Self.directSession()
  }

  // Chat owns pairing and SecureStore. Keep the native profile compatible
  // with the previous app, including an existing session or explicit sign-out.
  static func activate(_ server: String, _ key: String) async throws -> String {
    guard !key.isEmpty, let origin = URL(string: server).flatMap(Origin.init) else {
      throw URLError(.badURL)
    }
    if let current, current.origin == origin, current.key == key { return current.id }
    if let current { try await current.disconnect() }
    let binding = Data(SHA256.hash(data: Data(key.utf8)))
    if let saved = try Profile.read() {
      if URL(string: saved.server).flatMap(Origin.init) == origin,
        saved.key == key || saved.binding == binding {
        current = try Connection(saved, key: key)
        return saved.id
      }
      // A previous profile can end its own session without a bearer key.
      try await Connection(saved, key: "").disconnect()
    }
    let profile = Profile(server: server, binding: binding, id: "axe.drafts." + UUID().uuidString)
    current = try Connection(profile, key: key)
    return profile.id
  }

  static func active(_ id: String) throws -> Connection {
    guard let c = current, c.profile.id == id else { throw URLError(.cancelled) }
    return c
  }

  private func api(_ path: String) throws -> URLRequest {
    guard let url = URL(string: profile.server + "/api/" + path),
      origin.accepts(url)
    else { throw URLError(.badURL) }
    var request = URLRequest(url: url)
    request.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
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
    request.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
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
    guard let http = response as? HTTPURLResponse, let cookie = origin.sessionCookie(http) else {
      throw URLError(.userAuthenticationRequired)
    }
    return cookie
  }

  func session(expired: String? = nil) async throws -> String {
    guard self === Self.current else { throw URLError(.cancelled) }
    if let mint {
      let cookie = try await mint.value
      guard self === Self.current, cookie == profile.cookie else { throw URLError(.cancelled) }
      return cookie
    }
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
      do { try profile.save() } catch {
        profile.cookie = nil
        await revoke(cookie)
        throw error
      }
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
    guard self === Self.current, policy.signedOut else { return }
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
    let saved = Result { try profile.save() }
    NotificationCenter.default.post(name: Self.changed, object: self)
    // Changing the page cancels its scheme task. Revocation must outlive it.
    if let cookie { await Task { await revoke(cookie) }.value }
    _ = await pending?.result
    try saved.get()
  }

  func disconnect() async throws {
    if self === Self.current { Self.current = nil }
    try await signOut()
    try Profile.forget()
    try? FileManager.default.removeItem(at: URL.cachesDirectory.appendingPathComponent(profile.id))
    network.invalidateAndCancel()
  }
}

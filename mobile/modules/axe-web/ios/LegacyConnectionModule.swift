import ExpoModulesCore
import Security

// Keep the previous app’s Keychain record readable during migration. New
// connections keep their key in SecureStore only. The digest binds the native
// cookie to that key without storing it twice.
struct Profile: Codable {
  let server: String
  var key: String?
  var binding: Data?
  let id: String
  var cookie: String?
  var signedOut = false

  private static let query: [String: Any] = [
    kSecClass as String: kSecClassGenericPassword,
    kSecAttrService as String: "io.axe-os.mobile",
    kSecAttrAccount as String: "connection",
  ]

  static func read() throws -> Profile? {
    var request = query
    request[kSecReturnData as String] = true
    var result: CFTypeRef?
    let status = SecItemCopyMatching(request as CFDictionary, &result)
    if status == errSecItemNotFound { return nil }
    guard status == errSecSuccess, let data = result as? Data else { throw URLError(.cannotOpenFile) }
    return try JSONDecoder().decode(Profile.self, from: data)
  }

  static func forget() throws {
    let status = SecItemDelete(query as CFDictionary)
    guard status == errSecSuccess || status == errSecItemNotFound else { throw URLError(.cannotWriteToFile) }
  }

  func save() throws {
    let values: [String: Any] = [
      kSecValueData as String: try JSONEncoder().encode(self),
      kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
    ]
    var code = SecItemUpdate(Self.query as CFDictionary, values as CFDictionary)
    if code == errSecItemNotFound {
      // Only imported profiles have a key. A concurrent local disconnect
      // may already have deleted one while WebKit finishes signing out.
      if key != nil {
        if signedOut { return }
        throw URLError(.cannotWriteToFile)
      }
      code = SecItemAdd(Self.query.merging(values) { _, new in new } as CFDictionary, nil)
    }
    guard code == errSecSuccess else { throw URLError(.cannotWriteToFile) }
  }
}

public class LegacyConnectionModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LegacyConnection")
    AsyncFunction("read") { () throws -> [String: String]? in
      guard let profile = try Profile.read(), let key = profile.key else { return nil }
      return ["url": profile.server, "key": key]
    }
    AsyncFunction("forget") { try Profile.forget() }
  }
}

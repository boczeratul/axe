import ExpoModulesCore
import Security

public class LegacyConnectionModule: Module {
  private let query: [String: Any] = [
    kSecClass as String: kSecClassGenericPassword,
    kSecAttrService as String: "io.axe-os.mobile",
    kSecAttrAccount as String: "connection",
  ]

  private struct Profile: Decodable {
    let server: String
    let key: String
  }

  public func definition() -> ModuleDefinition {
    Name("LegacyConnection")
    AsyncFunction("read") { () throws -> [String: String]? in
      var request = self.query
      request[kSecReturnData as String] = true
      var result: CFTypeRef?
      let status = SecItemCopyMatching(request as CFDictionary, &result)
      if status == errSecItemNotFound { return nil }
      guard status == errSecSuccess, let data = result as? Data else { throw URLError(.cannotOpenFile) }
      let profile = try JSONDecoder().decode(Profile.self, from: data)
      return ["url": profile.server, "key": profile.key]
    }
    AsyncFunction("forget") {
      let status = SecItemDelete(self.query as CFDictionary)
      guard status == errSecSuccess || status == errSecItemNotFound else { throw URLError(.cannotWriteToFile) }
    }
  }
}

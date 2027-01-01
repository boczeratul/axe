import Foundation

let url = URL(string: "https://portal.example:8443")!
let origin = Origin(url)!
precondition(origin.accepts(URL(string: "https://PORTAL.example:8443/api/session")!))
precondition(
  Origin(URL(string: "https://example.com:443")!) == Origin(URL(string: "https://example.com")!))
let delegate = DirectOnly()
let task = URLSession.shared.dataTask(with: url)
for value in [
  "https://portal.example:8444", "https://portal.example", "http://portal.example:8443",
  "https://portal.example.evil.test:8443", "https://sub.portal.example:8443",
  "https://user@portal.example:8443", "file:///tmp/test",
] {
  let other = URL(string: value)!
  precondition(!origin.accepts(other))
  for status in [301, 302, 303, 307, 308] {
    let response = HTTPURLResponse(
      url: url, statusCode: status, httpVersion: nil,
      headerFields: ["Location": value])!
    var redirect = URLRequest(url: other)
    redirect.setValue("test", forHTTPHeaderField: "Authorization")
    redirect.setValue("test", forHTTPHeaderField: "Cookie")
    var called = false
    delegate.urlSession(
      .shared, task: task, willPerformHTTPRedirection: response, newRequest: redirect
    ) {
      precondition($0 == nil)
      called = true
    }
    precondition(called)
  }
}

var policy = SignInPolicy()
precondition(policy.action(hasCookie: false) == .mint)
precondition(policy.action(hasCookie: true) == .useCookie)
precondition(policy.action(hasCookie: true, expired: true) == .mint)
precondition(policy.action(hasCookie: true, expired: true) == .prompt)
precondition(policy.action(hasCookie: false) == .prompt)
var signedOut = SignInPolicy(signedOut: true)
precondition(signedOut.action(hasCookie: true) == .prompt)
precondition(signedOut.action(hasCookie: false, expired: true) == .prompt)
print("Origin, redirect, recovery and explicit sign-out checks passed.")

// Only an exact private portal origin can stand in for the connected server.
let local = URL(string: "axe-portal://portal.example:8443")!
for input in [
  nil, "null", "https://other.example", "axe-portal://other.example:8443",
  "axe-portal://portal.example", "axe-portal://portal.example:8443/path",
  "axe-portal://user@portal.example:8443", "axe-portal://portal.example:8443.evil.test",
] {
  var request = URLRequest(url: local)
  request.setValue(input, forHTTPHeaderField: "Origin")
  let trusted = request.prepareForPortal(server: url.appendingPathComponent("base"))
  precondition(trusted == (input == nil))
  precondition(request.value(forHTTPHeaderField: "Origin") == input)
}
var noOrigin = URLRequest(url: local)
noOrigin.httpMethod = "POST"
precondition(!noOrigin.prepareForPortal(server: url))
precondition(noOrigin.value(forHTTPHeaderField: "Origin") == nil)
var request = URLRequest(url: local)
request.httpMethod = "POST"
request.setValue(local.absoluteString, forHTTPHeaderField: "Origin")
request.setValue("bytes=2-5", forHTTPHeaderField: "Range")
request.setValue("test", forHTTPHeaderField: "Authorization")
request.setValue("test", forHTTPHeaderField: "Cookie")
request.setValue("test", forHTTPHeaderField: "Referer")
precondition(request.prepareForPortal(server: url.appendingPathComponent("base")))
precondition(request.value(forHTTPHeaderField: "Origin") == url.absoluteString)
precondition(request.value(forHTTPHeaderField: "Range") == "bytes=2-5")
for field in ["Authorization", "Cookie", "Referer"] {
  precondition(request.value(forHTTPHeaderField: field) == nil)
}

let expected = [
  "Content-Type": "video/mp4", "Content-Disposition": "attachment; filename=clip.mp4",
  "Content-Length": "4", "Content-Range": "bytes 2-5/8", "Accept-Ranges": "bytes",
  "Content-Security-Policy": "sandbox", "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
]
var fields = Dictionary(uniqueKeysWithValues: expected.map { ($0.key.lowercased(), $0.value) })
fields["set-cookie"] = "private=value"
fields["cache-control"] = "public"
fields["connection"] = "close"
let http = HTTPURLResponse(url: url, statusCode: 206, httpVersion: nil, headerFields: fields)!
precondition(http.portalHeaders == expected && http.isAttachment)
precondition(
  URL(string: "https://portal.example/api/docs/file?path=trail.md&download=1")!.isDocumentExport)
precondition(!URL(string: "https://portal.example/api/docs/file?path=trail.md")!.isDocumentExport)
let empty = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!
precondition(empty.portalHeaders["Content-Type"] == "application/octet-stream")

let hash = String(repeating: "a", count: 64)
for path in [
  "/api/blobs/\(hash)?download=1", "/b/\(hash)/name.html?exp=123",
  "/%61pi//blobs/\(hash)", "/b/\(hash)/", "/api/blobs/other",
] {
  precondition(URL(string: url.absoluteString + path)!.isPortalBlob)
}
for path in ["/api/blobs", "/api/tasks", "/board", "/d/b/\(hash)"] {
  precondition(!URL(string: url.absoluteString + path)!.isPortalBlob)
}
let encoded = URL(string: url.absoluteString + "/%61pi//blobs/\(hash)")!
precondition(encoded.nativeBlobLink?.path == "/api/blobs/\(hash)")
precondition(URL(string: url.absoluteString + "/b/invalid")!.nativeBlobLink == nil)
print("Portal request, response and blob route checks passed.")

for path in ["/form/#sealed", "/forms/1", "/%66orm/", "/prefix/form/"] {
  precondition(URL(string: url.absoluteString + path)!.isSealedForm)
}
precondition(!URL(string: url.absoluteString + "/format")!.isSealedForm)

func cookie(_ value: String, from address: URL = url, status: Int = 200) -> String? {
  origin.sessionCookie(HTTPURLResponse(
    url: address, statusCode: status, httpVersion: nil, headerFields: ["Set-Cookie": value])!)
}
let valid = "__Host-axe_read=sample; Path=/; Secure; HttpOnly; SameSite=Lax"
precondition(cookie(valid) == "__Host-axe_read=sample")
precondition(cookie(valid, from: URL(string: "https://portal.example:8444")!) == nil)
precondition(cookie(valid, status: 302) == nil)
for invalid in [
  "axe_read=sample; Path=/", "axe_read=; Path=/; HttpOnly",
  "other=sample; Path=/; HttpOnly", "axe_read=sample; Path=/d; HttpOnly",
  "__Host-axe_read=sample; Path=/; HttpOnly", "axe_read=sample; Path=/; HttpOnly; Domain=other.test",
] {
  precondition(cookie(invalid) == nil)
}
print("Sealed form and HttpOnly session checks passed.")

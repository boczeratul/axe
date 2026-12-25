import Foundation

let url = URL(string: "https://portal.example:8443")!
let origin = Origin(url)!
precondition(origin.accepts(URL(string: "https://PORTAL.example:8443/api/session")!))
precondition(Origin(URL(string: "https://example.com:443")!) == Origin(URL(string: "https://example.com")!))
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
    let response = HTTPURLResponse(url: url, statusCode: status, httpVersion: nil,
                                   headerFields: ["Location": value])!
    var redirect = URLRequest(url: other)
    redirect.setValue("test", forHTTPHeaderField: "Authorization")
    redirect.setValue("test", forHTTPHeaderField: "Cookie")
    var called = false
    delegate.urlSession(.shared, task: task, willPerformHTTPRedirection: response, newRequest: redirect) {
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

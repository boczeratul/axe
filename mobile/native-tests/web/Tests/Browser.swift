import UIKit
import XCTest

@MainActor
final class Browser: XCTestCase {
  let device = XCUIDevice.shared
  let env = ProcessInfo.processInfo.environment
  lazy var app = XCUIApplication(bundleIdentifier: env["APP_UNDER_TEST"]!)

  func control(_ id: String) -> XCUIElement {
    app.descendants(matching: .any).matching(identifier: id).firstMatch
  }

  func tap(_ id: String) {
    let item = control(id)
    XCTAssertTrue(item.exists || item.waitForExistence(timeout: 15), id)
    item.tap()
  }

  func page(_ title: String) async throws {
    let content = app.webViews.descendants(matching: .any)
      .matching(NSPredicate(format: "label CONTAINS[c] %@", title)).firstMatch
    XCTAssertTrue(content.exists || content.waitForExistence(timeout: 25), title)
    try await Task.sleep(for: .milliseconds(700))
  }

  // The simulator can report the new appearance before UIKit redraws.
  // Sample the native Reload button, independent of the site's own theme.
  func showsDarkChrome() -> Bool? {
    let screenshot = control("Reload").screenshot().image
    guard let image = screenshot.cgImage else { return nil }
    guard let bitmap = CGContext(data: nil, width: 1, height: 1, bitsPerComponent: 8,
      bytesPerRow: 1, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)
    else { return nil }
    bitmap.interpolationQuality = .high
    bitmap.draw(image, in: CGRect(x: 0, y: 0, width: 1, height: 1))
    return bitmap.data.map { $0.load(as: UInt8.self) < 128 }
  }

  func photos(_ name: String, dark: Bool) async throws {
    for _ in 0..<40 {
      if showsDarkChrome() == dark { break }
      try await Task.sleep(for: .seconds(1))
    }
    XCTAssertEqual(showsDarkChrome(), dark)
    let duo: Bool
    if #available(iOS 27.1, *) { duo = device.hinge != nil } else { duo = false }
    for folded in duo ? [false, true] : [false] {
      if #available(iOS 27.1, *), let hinge = device.hinge {
        hinge.angle = folded ? 0 : .pi
        try await Task.sleep(for: .seconds(3))
      }
      let capture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
      capture.name = name + (folded ? "-folded" : "") + (dark ? "-dark" : "-light")
      capture.lifetime = .keepAlways
      add(capture)
      if folded {
        // On the cover screen the vertical status bar occupies the trailing edge.
        XCTAssertLessThanOrEqual(control("Close").frame.maxX, app.frame.maxX - 44)
      }
    }
    if #available(iOS 27.1, *), let hinge = device.hinge {
      hinge.angle = .pi
      try await Task.sleep(for: .seconds(3))
    }
  }

  func server() {
    let button = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Server '")).firstMatch
    XCTAssertTrue(button.waitForExistence(timeout: 20))
    button.tap()
  }

  func connect() {
    if #available(iOS 27.1, *) { device.hinge?.angle = .pi }
    device.orientation = .portrait
    app.launch()
    if control("address").waitForExistence(timeout: 5) {
      tap("address")
      control("address").typeText("http://127.0.0.1:" + env["FIXTURE_PORT"]!)
      tap("key")
      control("key").typeText(env["FIXTURE_KEY"]!)
      tap("allow-http")
      tap("Connect")
    }
  }

  func testPages() async throws {
    continueAfterFailure = false
    connect()
    let dark = env["DARK"] == "1"
    server()
    tap("Control Plane")
    try await page("Map the coastal trail")
    try await photos("Portal", dark: dark)
    tap("Close")
    tap("Back")
    tap("Search")
    tap("search-input")
    control("search-input").typeText("http://127.0.0.1:" + env["OUTSIDE_PORT"]!)
    tap("result-open-browser-url")
    try await page("Public trail guide")
    try await photos("Browser", dark: dark)
    if env["DETAILED"] == "1" {
      for name in ["Go back", "Go forward", "Reload", "More", "Close"] {
        let frame = control(name).frame
        XCTAssertGreaterThanOrEqual(frame.width, 44, name)
        XCTAssertGreaterThanOrEqual(frame.height, 44, name)
      }
      tap("Reload")
      try await page("Updated Public trail guide")
      tap("Explore north")
      try await page("North headland")
      tap("Go back")
      try await page("Public trail guide")
      tap("Go forward")
      try await page("North headland")
      tap("Tide forecast")
      try await page("Tide times")
      tap("sheet-back")
      try await page("North headland")
      tap("More")
      tap("Share")
      let copy = app.cells["Copy"].firstMatch
      if copy.waitForExistence(timeout: 5) {
        copy.tap()
        XCTAssertTrue(copy.waitForNonExistence(timeout: 5))
      } else {
        app.buttons["Close"].firstMatch.tap()
      }
      tap("More")
      tap("Open in Safari")
      XCTAssertTrue(XCUIApplication(bundleIdentifier: "com.apple.mobilesafari").wait(for: .runningForeground, timeout: 10))
      app.activate()
      try await page("North headland")
      tap("Trail files")
      try await page("Export and range passed")
      try await page("Sandbox loaded")
      XCTAssertFalse(app.webViews.staticTexts["Sandbox script ran"].firstMatch.exists)
      XCTAssertFalse(app.webViews.staticTexts["Active sample"].firstMatch.exists)
      XCTAssertFalse(app.webViews.staticTexts["Stored markup"].firstMatch.exists)
      let seek = control("Seek video")
      XCTAssertTrue(seek.wait(for: \.isEnabled, toEqual: true, timeout: 10))
      seek.tap()
      try await page("Video seek passed")
      for item in ["Navigate to file", "Open file", "Navigate to named file"] {
        tap(item)
        XCTAssertTrue(control("Share").waitForExistence(timeout: 10))
        XCTAssertFalse(app.webViews.staticTexts["Active sample"].firstMatch.exists)
        tap("sheet-back")
        try await page("Export and range passed")
      }
      tap("Download trail")
      let save = app.buttons["Save"].firstMatch
      XCTAssertTrue(save.waitForExistence(timeout: 12))
      XCTAssertEqual(app.textFields["DOCPicker.filenameTextField"].firstMatch.value as? String, "trail")
      save.tap()
      XCTAssertTrue(save.waitForNonExistence(timeout: 10))
      tap("Visit redirect")
      tap("Retry")
      try await page("Trail reopened")
      tap("sheet-back")
      for route in ["routines", "services", "settings", "goals"] {
        try await page("Export and range passed")
        tap("Visit " + route)
        if route == "goals" { tap("Sign in") }
        try await page(route == "settings" ? "Runtimes" : route)
        if route != "goals" { tap("Go back") }
      }
      tap("More")
      tap("Sign out")
      XCTAssertTrue(control("Sign in").waitForExistence(timeout: 12))
      app.terminate()
      app.launch()
      server()
      tap("Control Plane")
      tap("Sign in")
      try await page("Map the coastal trail")
      tap("Close")
    } else {
      tap("Close")
      tap("Close search")
      server()
    }
    tap("Disconnect")
    app.alerts.buttons["Disconnect"].firstMatch.tap()
    XCTAssertTrue(control("address").waitForExistence(timeout: 15))
  }
}

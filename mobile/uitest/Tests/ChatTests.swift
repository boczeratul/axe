import XCTest

@MainActor
final class ChatTests: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "io.axe-os.mobile")
    private var server = ""

    override func setUpWithError() throws {
        continueAfterFailure = false
        guard let port = ProcessInfo.processInfo.environment["FIXTURE_PORT"].flatMap(Int.init),
              (1024...65535).contains(port) else { throw XCTSkip("Run test-simulator.sh") }
        server = "http://127.0.0.1:\(port)"
    }

    func control(_ id: String) -> XCUIElement {
        app.descendants(matching: .any).matching(identifier: id).firstMatch
    }

    func tap(_ id: String) {
        let item = control(id)
        XCTAssertTrue(item.waitForExistence(timeout: 8), id)
        item.tap()
    }

    func checkTargets(_ ids: [String], file: StaticString = #filePath, line: UInt = #line) {
        var frames = [String: CGRect]()
        for id in ids {
            let item = control(id)
            XCTAssertTrue(item.waitForExistence(timeout: 8), id, file: file, line: line)
            let frame = item.frame
            XCTAssertGreaterThanOrEqual(frame.width, 44, id, file: file, line: line)
            XCTAssertGreaterThanOrEqual(frame.height, 44, id, file: file, line: line)
            for (other, rect) in frames {
                XCTAssertFalse(frame.intersects(rect), "\(id) overlaps \(other)", file: file, line: line)
            }
            frames[id] = frame
        }
    }

    func connect() {
        app.launch()
        if control("server").waitForExistence(timeout: 2) {
            tap("server")
            // Wait for UIKit to finish moving the field before typing the repeated t.
            let field = control("server")
            XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 5))
            field.typeText("h")
            expectation(for: NSPredicate(format: "value == %@", "h"), evaluatedWith: field)
            waitForExpectations(timeout: 3)
            field.typeText(String(server.dropFirst()))
            XCTAssertEqual(control("server").value as? String, server)
            tap("key")
            control("key").typeText(ProcessInfo.processInfo.environment["FIXTURE_KEY"] ?? "fixture")
            tap("connect")
            XCTAssertTrue(control("Connection").waitForExistence(timeout: 10))
            // Exercise a Keychain restore and put any system password prompt away.
            app.terminate()
            app.launch()
            XCTAssertTrue(control("Connection").waitForExistence(timeout: 10))
        }
    }

    @discardableResult
    func api(_ path: String, _ body: [String: Any]? = nil, method: String = "POST") async throws -> [String: Any] {
        var request = URLRequest(url: URL(string: server + "/api/" + path)!)
        if let body {
            request.httpMethod = method
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        let (data, response) = try await URLSession.shared.data(for: request)
        XCTAssertTrue((200..<300).contains((response as! HTTPURLResponse).statusCode))
        return try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    func send(_ text: String, chat: Int) {
        let id = "compose-chat-\(chat)"
        tap(id)
        control(id).typeText(text)
        // The keyboard can still be entering when Send first appears. A tap
        // at the old button position types a key instead of sending the draft.
        let send = control("send-chat-\(chat)")
        let keyboard = app.keyboards.firstMatch
        let window = app.windows.firstMatch
        let ready = NSPredicate { _, _ in
            guard keyboard.exists, send.exists else { return false }
            let top = keyboard.frame.minY
            return top < window.frame.maxY && send.frame.maxY <= top && send.isHittable
        }
        expectation(for: ready, evaluatedWith: send)
        waitForExpectations(timeout: 8)
        send.tap()
        XCTAssertTrue(app.staticTexts[text].waitForExistence(timeout: 8))
    }

    func shot(_ name: String) {
        let capture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        capture.name = name
        capture.lifetime = .keepAlways
        add(capture)
    }

    func waitForPage(_ text: String) async throws {
        let content = app.webViews.descendants(matching: .any)
            .matching(NSPredicate(format: "label CONTAINS[c] %@", text)).firstMatch
        XCTAssertTrue(content.waitForExistence(timeout: 20), text)
        try await Task.sleep(for: .seconds(1))
    }

    func openGuide() async throws {
        tap("chat-1")
        let link = app.staticTexts.containing(NSPredicate(format: "label CONTAINS 'Public guide'")).firstMatch
        XCTAssertTrue(link.waitForExistence(timeout: 8))
        link.coordinate(withNormalizedOffset: CGVector(dx: 0.85, dy: 0.5)).tap()
        try await browserPage("Public trail guide")
    }

    func browserPage(_ title: String) async throws {
        try await waitForPage(title)
        XCTAssertFalse(app.textFields["Address"].firstMatch.exists)
        checkTargets(["Page actions"])
    }

    func pageAction(_ title: String) {
        tap("Page actions")
        let action = app.buttons[title].firstMatch
        XCTAssertTrue(action.waitForExistence(timeout: 5), title)
        action.tap()
    }

    func testTextAttachments() async throws {
        connect()
        tap("chat-1")
        func check(_ place: String) throws {
            let prefix = place.hasSuffix("Thread") ? "週末" : ""
            checkTargets(["Open " + prefix + "路線.md", "Open " + prefix + "集合.txt"])
            shot(place + " files")
            for (name, content) in [("路線.md", "海岸步道"), ("集合.txt", "集合時間 09:30 **碼頭**")] {
                tap("Open " + prefix + name)
                XCTAssertTrue(control("Share file").waitForExistence(timeout: 8))
                // The heading should be a separate label with no Markdown syntax.
                let predicate = name.hasSuffix(".md") ? "label == %@" : "label CONTAINS %@"
                let text = app.staticTexts.matching(NSPredicate(format: predicate, content)).firstMatch
                XCTAssertTrue(text.waitForExistence(timeout: 8), name)
                shot(place + " " + name)
                tap("Close preview")
            }
        }
        func readFiles(_ place: String) async throws {
            if #available(iOS 27.1, *), let hinge = XCUIDevice.shared.hinge {
                for folded in [true, false] {
                    hinge.angle = folded ? 0 : .pi
                    try await Task.sleep(for: .seconds(1))
                    try check((folded ? "Folded " : "Unfolded ") + place)
                }
            } else {
                try check(place)
            }
        }
        try await readFiles("Chat")
        tap("Threads")
        tap("thread-3")
        try await readFiles("Thread")
    }

    func testBrowser() async throws {
        guard ProcessInfo.processInfo.environment["FIXTURE_KEY"] != nil else { throw XCTSkip("Use the Canvas fixture") }
        if #available(iOS 27.1, *) { XCUIDevice.shared.hinge?.angle = .pi }
        XCUIDevice.shared.orientation = .portrait
        connect()
        if control("Back to chats").exists { tap("Back to chats") }
        try await openGuide()
        shot("Browser preview")
        tap("New tab")
        try await browserPage("Public trail guide")
        checkTargets(["Page actions", "Add tab", "Close pane"])
        tap("Page actions")
        XCTAssertFalse(app.buttons["Back"].exists)
        XCTAssertFalse(app.buttons["Forward"].exists)
        XCTAssertFalse(app.buttons["Sign out"].exists)
        app.buttons["Reload"].firstMatch.tap()
        try await waitForPage("Updated Public trail guide")
        if #available(iOS 27.1, *), let hinge = XCUIDevice.shared.hinge {
            hinge.angle = 0
            try await Task.sleep(for: .seconds(3))
            try await browserPage("Public trail guide")
        }
        app.webViews.links["Explore north"].firstMatch.tap()
        try await browserPage("North headland")
        XCTAssertTrue(control("tab-0").label.contains("localhost"))
        if app.frame.width < 640 {
            shot("Browser folded")
            // The workspace also listens at the left edge in compact mode.
            let web = app.webViews.firstMatch
            let left = web.coordinate(withNormalizedOffset: CGVector(dx: 0.005, dy: 0.5))
            let right = web.coordinate(withNormalizedOffset: CGVector(dx: 0.995, dy: 0.5))
            left.press(forDuration: 0.05, thenDragTo: web.coordinate(withNormalizedOffset: CGVector(dx: 0.72, dy: 0.5)),
                       withVelocity: .fast, thenHoldForDuration: 0.1)
            try await browserPage("Public trail guide")
            right.press(forDuration: 0.05, thenDragTo: web.coordinate(withNormalizedOffset: CGVector(dx: 0.28, dy: 0.5)),
                       withVelocity: .fast, thenHoldForDuration: 0.1)
            try await browserPage("North headland")
            if #available(iOS 27.1, *) { XCUIDevice.shared.hinge?.angle = .pi }
            try await Task.sleep(for: .seconds(3))
        }
        pageAction("Back")
        try await browserPage("Public trail guide")
        XCTAssertTrue(control("tab-0").label.contains("127.0.0.1"))
        pageAction("Forward")
        try await browserPage("North headland")
        shot("Browser unfolded")
        app.webViews.links["Tide forecast"].firstMatch.tap()
        try await browserPage("Tide times")
        tap("Open in pane")
        try await browserPage("Tide times")
        pageAction("Reload")
        try await waitForPage("Updated Tide times")
        if app.frame.width >= 1000 {
            XCUIDevice.shared.orientation = .landscapeLeft
            XCTAssertTrue(control("Resize panes").waitForExistence(timeout: 8))
            try await waitForPage("North headland")
            shot("Browser split")
            app.webViews.staticTexts["North headland"].firstMatch.tap()
            pageAction("Reload")
            try await waitForPage("Updated North headland")
            XCUIDevice.shared.orientation = .portrait
        } else {
            pageAction("Share")
            let close = app.buttons["Close"].firstMatch
            // The system share controller can also appear as a popover with no Close button.
            if close.waitForExistence(timeout: 3) {
                close.tap()
            } else {
                let copy = app.cells["Copy"].firstMatch
                XCTAssertTrue(copy.waitForExistence(timeout: 5))
                copy.tap()
                XCTAssertTrue(copy.waitForNonExistence(timeout: 5))
            }
            pageAction("Open in Safari")
            XCTAssertTrue(XCUIApplication(bundleIdentifier: "com.apple.mobilesafari").wait(for: .runningForeground, timeout: 10))
            app.activate()
        }
        tap("Back to chats")
        if !control("Connection").isHittable { tap("Chats") }
        tap("Connection")
        app.buttons["Disconnect"].firstMatch.tap()
        XCTAssertTrue(control("server").waitForExistence(timeout: 10))
    }

    func testPortal() async throws {
        guard ProcessInfo.processInfo.environment["FIXTURE_KEY"] != nil else { throw XCTSkip("Use the Canvas fixture") }
        if #available(iOS 27.1, *) { XCUIDevice.shared.hinge?.angle = .pi }
        XCUIDevice.shared.orientation = .portrait
        connect()
        if control("Back to chats").exists { tap("Back to chats") }
        tap("Connection")
        app.buttons["Control Plane"].firstMatch.tap()
        try await waitForPage("Map the coastal trail")
        shot("Tasks")
        XCTAssertFalse(app.textFields["Address"].firstMatch.exists)
        tap("Back to chats")
        try await openGuide()
        app.webViews.links["Trail files"].firstMatch.tap()
        try await browserPage("Export and range passed")
        tap("New tab")
        try await browserPage("Export and range passed")
        try await waitForPage("Sandbox loaded")
        let seek = app.webViews.buttons["Seek video"].firstMatch
        XCTAssertTrue(seek.wait(for: \.isEnabled, toEqual: true, timeout: 10))
        seek.tap()
        try await waitForPage("Video seek passed")
        XCTAssertFalse(app.webViews.staticTexts["Sandbox script ran"].firstMatch.exists)
        XCTAssertFalse(app.webViews.staticTexts["Active sample"].firstMatch.exists)
        XCTAssertFalse(app.webViews.staticTexts["Stored markup"].firstMatch.exists)
        for item in ["Navigate to file", "Open file", "Navigate to named file"] {
            let link = app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label == %@", item)).firstMatch
            XCTAssertTrue(link.waitForExistence(timeout: 10), item)
            link.tap()
            XCTAssertTrue(control("Share file").waitForExistence(timeout: 8))
            XCTAssertTrue(app.staticTexts.containing(NSPredicate(format: "label CONTAINS '<title>Sample file</title>'"))
                .firstMatch.waitForExistence(timeout: 8))
            shot(item)
            tap("Close preview")
        }
        let download = app.webViews.links["Download trail"].firstMatch
        XCTAssertTrue(download.waitForExistence(timeout: 10))
        download.tap()
        let save = app.buttons["Save"].firstMatch
        XCTAssertTrue(save.waitForExistence(timeout: 10))
        let name = app.textFields["DOCPicker.filenameTextField"].firstMatch
        XCTAssertTrue(name.waitForExistence(timeout: 8))
        XCTAssertEqual(name.value as? String, "trail")
        try await Task.sleep(for: .seconds(1))
        shot("Document export")
        save.tap()
        XCTAssertTrue(save.waitForNonExistence(timeout: 10))
        for path in ["routines", "goals", "services", "redirect", "settings"] {
            app.webViews.links["Visit " + path].firstMatch.tap()
            if path == "redirect" {
                XCTAssertTrue(app.staticTexts["Unable to load this page."].waitForExistence(timeout: 10))
                tap("Retry")
                try await browserPage("Trail reopened")
                tap("Close preview")
            } else {
                try await waitForPage(path == "settings" ? "Runtimes" : path)
                shot(path)
                if path != "settings" { pageAction("Back") }
            }
            if path != "settings" { try await waitForPage("Export and range passed") }
        }
        tap("Page actions")
        app.buttons["Sign out"].firstMatch.tap()
        XCTAssertTrue(control("Sign in").waitForExistence(timeout: 8))
        app.terminate()
        app.launch()
        tap("Sign in")
        try await waitForPage("Runtimes")
        tap("Back to chats")
        tap("Connection")
        app.buttons["Disconnect"].firstMatch.tap()
        XCTAssertTrue(control("server").waitForExistence(timeout: 10))
    }

    func testCanvas() async throws {
        guard ProcessInfo.processInfo.environment["FIXTURE_KEY"] != nil else { throw XCTSkip("Use the Canvas fixture") }
        if #available(iOS 27.1, *) { XCUIDevice.shared.hinge?.angle = .pi }
        XCUIDevice.shared.orientation = .portrait
        connect()
        if control("Back to chats").exists { tap("Back to chats") }
        tap("Connection")
        app.buttons["Control Plane"].firstMatch.tap()
        try await waitForPage("Map the coastal trail")
        shot("Control Plane")
        XCTAssertTrue(app.webViews.firstMatch.waitForExistence(timeout: 6))
        tap("Back to chats")
        tap("chat-1")
        let draft = control("compose-chat-1")
        draft.tap()
        draft.typeText("Meet at nine")
        // The inverted history can report the pre-keyboard card frame to
        // XCTest. Return through Chats and verify the draft before tapping.
        if app.keyboards.firstMatch.exists {
            if !control("chat-1").isHittable { tap("Chats") }
            tap("chat-1")
            XCTAssertTrue(app.keyboards.firstMatch.waitForNonExistence(timeout: 5))
        }
        XCTAssertEqual(draft.value as? String, "Meet at nine")
        tap("doc:trail.md")
        XCTAssertTrue(app.staticTexts["Coastal walk"].waitForExistence(timeout: 8))
        tap("New tab")
        try await Task.sleep(for: .seconds(1))
        shot("Document")
        if #available(iOS 27.1, *), let hinge = XCUIDevice.shared.hinge {
            hinge.angle = 0
            try await Task.sleep(for: .seconds(2))
            shot("Cover portrait")
            XCUIDevice.shared.orientation = .landscapeLeft
            try await Task.sleep(for: .seconds(2))
            shot("Cover landscape")
            hinge.angle = .pi
            try await Task.sleep(for: .seconds(2))
            shot("Inner landscape")
            XCUIDevice.shared.orientation = .portrait
            try await Task.sleep(for: .seconds(1))
            XCTAssertEqual(draft.value as? String, "Meet at nine")
        }
        tap("Back to chats")
        tap("task:1")
        tap("Runs")
        tap("run-1")
        XCTAssertTrue(app.staticTexts.containing(NSPredicate(format: "label CONTAINS 'coastal route'")).firstMatch.waitForExistence(timeout: 10))
        tap("Tools")
        app.buttons.containing(NSPredicate(format: "label CONTAINS 'read trail notes'")).firstMatch.tap()
        tap("All")
        tap("Open in pane")
        try await Task.sleep(for: .seconds(1))
        shot("Run trace")
        if app.frame.width >= 1000 {
            XCUIDevice.shared.orientation = .landscapeLeft
            XCTAssertTrue(control("Resize panes").waitForExistence(timeout: 8))
            XCTAssertTrue(app.staticTexts["Coastal walk"].waitForExistence(timeout: 8))
            try await Task.sleep(for: .seconds(1))
            shot("Split")
            XCUIDevice.shared.orientation = .portrait
        }
        tap("Back to chats")
        tap("Open Trail.png")
        XCTAssertTrue(control("File image").waitForExistence(timeout: 10))
        tap("New tab")
        try await Task.sleep(for: .seconds(1))
        shot("Image")
        app.terminate()
        app.launch()
        XCTAssertTrue(control("File image").waitForExistence(timeout: 12))
        tap("tab-1")
        XCTAssertTrue(control("Tools").waitForExistence(timeout: 8))
        tap("Back to chats")
        tap("chat-1")
        XCTAssertEqual(draft.value as? String, "Meet at nine")
        let link = app.staticTexts.containing(NSPredicate(format: "label CONTAINS 'Public guide'")).firstMatch
        link.coordinate(withNormalizedOffset: CGVector(dx: 0.85, dy: 0.5)).tap()
        XCTAssertTrue(app.webViews.staticTexts["Public trail guide"].firstMatch.waitForExistence(timeout: 8))
        tap("Close preview")
        if !control("Connection").isHittable { tap("Chats") }
        tap("Connection")
        app.buttons["Disconnect"].firstMatch.tap()
        XCTAssertTrue(control("server").waitForExistence(timeout: 10))
    }

    func testConversation() async throws {
        if #available(iOS 27.1, *) { XCUIDevice.shared.hinge?.angle = .pi }
        let name = String(UUID().uuidString.prefix(6))
        let direct = try await api("chats/pair", ["with": "cedar"])
        let main = try XCTUnwrap(direct["id"] as? Int)
        connect()
        checkTargets(["Connection", "Search chats", "Open Canvas", "chat-\(main)"])
        tap("chat-\(main)")
        checkTargets(["Chats", "Canvas", "Threads", "compose-chat-\(main)", "voice-chat-\(main)", "options-chat-\(main)"])
        XCTAssertFalse(control("New thread").exists)
        send("Hello \(name)", chat: main)
        let text = "New route \(name)"
        let root = try await api("chats/\(main)/messages", ["actor":"bot:cedar","text":text,"client":"fixture"])
        XCTAssertTrue(app.staticTexts[text].waitForExistence(timeout: 8))
        let message = try XCTUnwrap(root["id"] as? Int)
        let result = try await api("chats/\(main)/messages/\(message)/thread", ["title":text])
        let thread = try XCTUnwrap(result["id"] as? Int)
        try await api("chats/\(thread)/messages", ["actor":"bot:cedar","text":"Trail map","client":"fixture"])
        tap("Threads")
        checkTargets([control("Close threads").exists ? "Close threads" : "Threads", "New thread", "Include archived", "thread-\(thread)"])
        XCTAssertEqual(app.buttons.matching(identifier: "New thread").count, 1)
        tap("thread-\(thread)")
        send("Reply \(name)", chat: thread)
        if app.frame.width >= 640 {
            for id in [main,thread] {
                XCTAssertTrue(control("compose-chat-\(id)").isHittable)
                try await api("chats/\(id)/messages", ["actor":"bot:cedar","text":"Live \(name) \(id)","client":"fixture"])
            }
            for id in [main,thread] {
                XCTAssertTrue(app.staticTexts["Live \(name) \(id)"].waitForExistence(timeout: 8))
            }
        }
        capture("Chat and thread")
        if #available(iOS 27.1, *), let hinge = XCUIDevice.shared.hinge {
            let left = control("compose-chat-\(main)")
            let right = control("compose-chat-\(thread)")
            left.tap()
            left.typeText("Main draft")
            right.tap()
            right.typeText("Thread draft")
            hinge.angle = 0
            XCTAssertTrue(left.wait(for: \.isHittable, toEqual: false, timeout: 8))
            XCTAssertTrue(right.wait(for: \.isHittable, toEqual: true, timeout: 8))
            right.typeText(" kept")
            capture("Cover draft")
            hinge.angle = .pi
            XCTAssertTrue(left.wait(for: \.isHittable, toEqual: true, timeout: 8))
            XCUIDevice.shared.orientation = .landscapeLeft
            // UIKit reports orientation before the keyboard finishes rotating.
            expectation(for: NSPredicate { _, _ in left.isHittable && right.isHittable }, evaluatedWith: app)
            waitForExpectations(timeout: 8)
            XCTAssertEqual(left.value as? String, "Main draft")
            XCTAssertEqual(right.value as? String, "Thread draft kept")
            capture("Landscape drafts")
            XCUIDevice.shared.orientation = .portrait
        }
        tap("Thread actions")
        app.buttons["Archive"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["Archived"].waitForExistence(timeout: 8))
        let archived = try await api("chats/\(thread)")
        XCTAssertNotNil(archived["archived_at"] as? String)
    }
}

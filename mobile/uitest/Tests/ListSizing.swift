import XCTest

extension ChatTests {
    func testListSizing() async throws {
        guard #available(iOS 27.1, *), let hinge = XCUIDevice.shared.hinge else {
            throw XCTSkip("Requires a folding simulator")
        }
        hinge.angle = .pi
        XCUIDevice.shared.orientation = .portrait
        func post(_ chat: Int, _ text: String) async throws -> Int {
            let row = try await api("chats/\(chat)/messages", ["actor":"bot:cedar", "client":"fixture", "text":text])
            return try XCTUnwrap(row["id"] as? Int)
        }
        let root = try await post(1, "Island walk")
        let result = try await api("chats/1/messages/\(root)/thread", ["title":"Island walk"])
        let thread = try XCTUnwrap(result["id"] as? Int)
        let first = "沿著海岸走到 North Beach，帶好地圖。"
        let last = "回程在 Sunset Pier 集合，一起搭船回市區。"
        let list = "行程\n\n1. \(first)\n2. \(last)"
        let main = try await post(1, list)
        let next = try await post(1, "OK")
        let reply = try await post(thread, list)
        let end = try await post(thread, "OK")
        connect()
        tap("chat-1")
        func check(_ id: Int, _ following: Int, _ chat: Int) {
            let bubble = control("bubble-\(id)")
            let small = control("bubble-\(following)")
            XCTAssertTrue(small.waitForExistence(timeout: 6))
            let frame = bubble.frame
            let width = control("history-\(chat)").frame.width
            XCTAssertGreaterThan(frame.width, min(360, width - 70))
            for text in [first, last] {
                let item = bubble.staticTexts.matching(identifier: text).firstMatch
                XCTAssertTrue(frame.contains(item.frame), "\(item.frame) outside \(frame)")
            }
            XCTAssertLessThan(small.frame.width, width * 0.65)
            XCTAssertLessThanOrEqual(frame.maxY, small.frame.minY)
        }
        tap("Threads")
        tap("thread-\(thread)")
        XCTAssertTrue(control("bubble-\(end)").waitForExistence(timeout: 8))
        try await Task.sleep(for: .milliseconds(500))
        shot("Island itinerary")
        check(reply, end, thread)
        check(main, next, 1)
        let grip = control("Threads sidebar width")
        let start = grip.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.25))
        let width = control("history-1").frame.width
        start.press(forDuration: 0.1, thenDragTo: start.withOffset(CGVector(dx: -55, dy: 0)))
        XCTAssertLessThan(control("history-1").frame.width, width)
        check(main, next, 1)
        check(reply, end, thread)
        grip.doubleTap()
        hinge.angle = 0
        XCTAssertTrue(grip.waitForNonExistence(timeout: 6))
        check(reply, end, thread)
        tap("Back to threads")
        tap("Close threads")
        check(main, next, 1)
        hinge.angle = .pi
        try await Task.sleep(for: .seconds(1))
        check(main, next, 1)
    }

    func testMarkdownFrames() async throws {
        guard #available(iOS 27.1, *), let hinge = XCUIDevice.shared.hinge else {
            throw XCTSkip("Requires a folding simulator")
        }
        hinge.angle = .pi
        let image = try XCTUnwrap(ProcessInfo.processInfo.environment["FIXTURE_IMAGE"])
        let root = try await api("chats/1/messages", ["actor":"bot:cedar", "client":"fixture", "text":"Equipment"])
        let mid = try XCTUnwrap(root["id"] as? Int)
        let result = try await api("chats/1/messages/\(mid)/thread", ["title":"Equipment"])
        let thread = try XCTUnwrap(result["id"] as? Int)
        try await api("chats/\(thread)/messages", ["actor":"bot:cedar", "client":"fixture", "text":"Ready"])
        connect()
        app.terminate()
        app.launchArguments += ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryXXL"]
        app.launch()
        tap("chat-1")
        tap("Threads")
        tap("thread-\(thread)")
        XCTAssertTrue(control("compose-chat-\(thread)").waitForExistence(timeout: 8))
        let note = "登山前確認裝備齊全，帶上雨衣、飲用水和足夠的食物。"
        let cases = [
            ("- Pack\n  - \(note)", note),
            ("- [x] Map\n- [ ] \(note)", note),
            ("> \(note)", note),
            ("| Kit | Count |\n| --- | --- |\n| Flasks | Two |", "Two"),
            ("```\ncheck gear\n```", "check gear"),
            ("![Badge](/b/\(image)/badge.png)", "Open Badge"),
            ("Packing notes", "bot:cedar"),
            (String(repeating: "1. \(note)\n", count: 6) + "7. All packed", "All packed")
        ]
        func checkBlocks(in chat: Int) async throws {
            for (text, marker) in cases {
                let path = "chats/\(chat)/messages"
                var body: [String:Any] = ["actor":"bot:cedar", "client":"fixture", "text":text]
                if marker == "bot:cedar" { body["refs"] = [marker] }
                let row = try await api(path, body)
                let id = try XCTUnwrap(row["id"] as? Int)
                let following = try await api(path, ["actor":"owner", "client":"fixture", "text":"OK"])
                let next = try XCTUnwrap(following["id"] as? Int)
                let bubble = control("bubble-\(id)")
                let small = control("bubble-\(next)")
                XCTAssertTrue(small.waitForExistence(timeout: 8))
                let toggle = control("toggle-\(id)")
                if marker == "All packed" {
                    XCTAssertTrue(toggle.waitForExistence(timeout: 4))
                    XCTAssertTrue(bubble.frame.contains(toggle.frame))
                    XCTAssertLessThanOrEqual(bubble.frame.maxY, small.frame.minY)
                    toggle.tap()
                    XCTAssertTrue(toggle.wait(for: \.label, toEqual: "Show less", timeout: 4))
                }
                let item = bubble.descendants(matching: .any).matching(
                    NSPredicate(format: "identifier == %@ OR label CONTAINS %@", marker, marker)
                ).firstMatch
                XCTAssertTrue(item.waitForExistence(timeout: 5), marker)
                if marker == "Open Badge" {
                    // Wait for the thumbnail, not just the link shown during loading.
                    let loaded = NSPredicate { _, _ in item.frame.height > 144 }
                    await fulfillment(of: [XCTNSPredicateExpectation(predicate: loaded, object: item)], timeout: 6)
                }
                XCTAssertTrue(bubble.frame.contains(item.frame), "\(marker) \(item.frame) outside \(bubble.frame)")
                XCTAssertLessThanOrEqual(bubble.frame.maxY, small.frame.minY, marker)
                if marker == "All packed" {
                    // Return to the bottom before posting the next set of fixtures.
                    let history = control("history-\(chat)")
                    history.swipeUp()
                }
            }
        }
        try await checkBlocks(in: 1)
        try await checkBlocks(in: thread)
        hinge.angle = 0
        XCTAssertTrue(control("Threads sidebar width").waitForNonExistence(timeout: 6))
        try await checkBlocks(in: thread)
        tap("Back to threads")
        tap("Close threads")
        try await checkBlocks(in: 1)
        hinge.angle = .pi
    }
}

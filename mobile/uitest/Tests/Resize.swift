import XCTest

extension ChatTests {
    private func openSplit() throws {
        guard #available(iOS 27.1, *), let hinge = XCUIDevice.shared.hinge else {
            throw XCTSkip("Requires a folding simulator")
        }
        hinge.angle = .pi
        XCUIDevice.shared.orientation = .portrait
        connect()
        tap("chat-1")
        tap("Threads")
        XCTAssertTrue(control("Threads sidebar width").waitForExistence(timeout: 5))
    }

    func testWidthWhileHeld() throws {
        try openSplit()
        let grip = control("Threads sidebar width")
        grip.doubleTap()
        let input = control("compose-chat-1")
        // Finish the previous case's draft on the isolated loopback fixture.
        let previous = control("send-chat-1")
        if previous.exists && previous.isHittable {
            previous.tap()
            XCTAssertTrue(previous.waitForNonExistence(timeout: 5))
        }
        input.tap()
        input.typeText("Trail draft")
        XCTAssertEqual(input.value as? String, "Trail draft")
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 5))
        let main = control("history-1")
        let list = control("thread-list")
        let before = (main.frame.width, list.frame.width)
        let start = grip.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.25))
        var sample: (CGFloat, CGFloat, TimeInterval)?
        let began = ProcessInfo.processInfo.systemUptime
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.8) {
            sample = (self.control("history-1").frame.width, self.control("thread-list").frame.width, ProcessInfo.processInfo.systemUptime - began)
        }
        start.press(forDuration: 0.1, thenDragTo: start.withOffset(CGVector(dx: -55, dy: 0)),
                    withVelocity: .fast, thenHoldForDuration: 4)
        let held = try XCTUnwrap(sample)
        XCTAssertLessThan(held.2, 4)
        XCTAssertEqual(held.0, before.0 - 55, accuracy: 3)
        XCTAssertEqual(held.1, before.1 + 55, accuracy: 3)
        XCTAssertTrue(app.keyboards.firstMatch.exists)
        input.typeText("!")
        XCTAssertTrue((input.value as? String)?.hasSuffix("Trail draft!") == true)
        grip.doubleTap()
    }

    func testWidthReadingPosition() async throws {
        app.terminate()
        func post(_ chat: Int, _ text: String) async throws -> Int {
            let row = try await api("chats/\(chat)/messages", ["actor":"bot:cedar", "client":"fixture", "text":text])
            return try XCTUnwrap(row["id"] as? Int)
        }
        let root = try await post(1, "Field notes")
        let result = try await api("chats/1/messages/\(root)/thread", ["title":"Field notes"])
        let thread = try XCTUnwrap(result["id"] as? Int)
        var rows = [[Int]]()
        for chat in [1, thread] {
            var ids = [Int]()
            for i in 1...16 {
                let line = "Waypoint \(i). Check the map and follow the trail to the river crossing near the old bridge."
                ids.append(try await post(chat, i == 14 ? String(repeating: line + "\n\n", count: 25) : line))
            }
            rows.append(ids)
        }
        try openSplit()
        tap("thread-\(thread)")
        XCTAssertTrue(control("history-\(thread)").waitForExistence(timeout: 5))
        let grip = control("Threads sidebar width")
        grip.doubleTap()
        func drag(_ dx: CGFloat) {
            let start = grip.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.25))
            start.press(forDuration: 0.1, thenDragTo: start.withOffset(CGVector(dx: dx, dy: 0)),
                        withVelocity: .slow, thenHoldForDuration: 0.4)
        }
        let latest = rows.map { control("bubble-\($0.last!)") }
        let bottom = latest.map { $0.frame.maxY }
        let initial = grip.frame.midX
        drag(-55)
        XCTAssertEqual(grip.frame.midX, initial - 55, accuracy: 3)
        for (i, chat) in [1, thread].enumerated() {
            XCTAssertEqual(latest[i].frame.maxY, bottom[i], accuracy: 3)
            XCTAssertEqual(control("toggle-\(rows[i][13])").label, "Show more")
            let history = control("history-\(chat)")
            let point = history.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.2))
            point.press(forDuration: 0.1, thenDragTo: point.withOffset(CGVector(dx: 0, dy: 360)),
                        withVelocity: .fast, thenHoldForDuration: 0.5)
        }
        // The inverted histories anchor the bottom edge of the first visible row.
        let anchors = rows.map { control("bubble-\($0[13])") }
        let positions = anchors.map { $0.frame.maxY }
        for row in latest { XCTAssertFalse(row.isHittable) }
        drag(110)
        XCTAssertEqual(grip.frame.midX, initial + 55, accuracy: 3)
        for (i, row) in anchors.enumerated() {
            XCTAssertTrue(row.exists)
            XCTAssertEqual(row.frame.maxY, positions[i], accuracy: 3)
            XCTAssertEqual(control("toggle-\(rows[i][13])").label, "Show more")
        }
        grip.doubleTap()
    }
}

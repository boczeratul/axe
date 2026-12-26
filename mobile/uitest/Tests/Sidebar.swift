import XCTest

extension ChatTests {
    func testBadge() async throws {
        guard #available(iOS 27.1, *), let hinge = XCUIDevice.shared.hinge else {
            throw XCTSkip("Requires a folding simulator")
        }
        hinge.angle = 0
        XCUIDevice.shared.orientation = .portrait
        let body = ["actor": "bot:cedar", "client": "fixture", "text": "North ridge forecast"]
        let root = try await api("chats/1/messages", body)
        let mid = try XCTUnwrap(root["id"] as? Int)
        let thread = try await api("chats/1/messages/\(mid)/thread", ["title": "Weather updates"])
        let id = try XCTUnwrap(thread["id"] as? Int)
        connect()
        tap("chat-1")
        let button = control("Threads")
        func check(_ label: String) {
            XCTAssertTrue(button.wait(for: \.label, toEqual: label, timeout: 8), button.label)
        }
        check("Threads")
        let initial = button.frame
        let reply = ["actor": "bot:cedar", "client": "fixture", "text": "Clear skies"]
        try await api("chats/\(id)/messages", reply)
        check("Threads, 1 unread")
        XCTAssertEqual(initial, button.frame)
        capture("Threads folded 1")
        try await api("chats/1/messages", ["actor": "bot:cedar", "client": "fixture", "text": "Trail map ready"])
        XCTAssertTrue(app.staticTexts["Trail map ready"].waitForExistence(timeout: 6))
        XCTAssertEqual(button.label, "Threads, 1 unread")
        var last = 0
        for _ in 2...12 {
            let message = try await api("chats/\(id)/messages", reply)
            last = try XCTUnwrap(message["id"] as? Int)
        }
        check("Threads, 12 unread")
        capture("Threads folded 12")
        hinge.angle = .pi
        XCTAssertTrue(button.wait(for: \.isHittable, toEqual: true, timeout: 6))
        checkTargets(["Canvas", "Threads"])
        capture("Threads unfolded 12")
        try await api("chats/\(id)/read", ["seq": last])
        check("Threads")
        try await api("chats/\(id)/messages", reply)
        check("Threads, 1 unread")
        capture("Threads unfolded 1")
        button.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: 0.2)).tap()
        tap("thread-\(id)")
        check("Threads")
    }

    func testThreadInsets() async throws {
        guard #available(iOS 27.1, *), let hinge = XCUIDevice.shared.hinge else {
            throw XCTSkip("Requires a folding simulator")
        }
        hinge.angle = .pi
        XCUIDevice.shared.orientation = .portrait
        let body = ["actor": "bot:cedar", "client": "fixture", "text": "Trail conditions"]
        let root = try await api("chats/1/messages", body)
        let mid = try XCTUnwrap(root["id"] as? Int)
        let result = try await api("chats/1/messages/\(mid)/thread", ["title": "Valley route and overnight stops along the north ridge"])
        let id = try XCTUnwrap(result["id"] as? Int)
        try await api("chats/\(id)/messages", body)
        connect()
        tap("chat-1")
        tap("Threads")
        let name = "thread-\(id)"
        tap(name)
        tap("Back to threads")
        func checkInsets() {
            let row = control(name)
            XCTAssertTrue(row.wait(for: \.isSelected, toEqual: true, timeout: 5))
            let box = row.frame
            let list = control("thread-list").frame
            let filter = control("filter-box").frame
            XCTAssertGreaterThanOrEqual(box.height, 44)
            XCTAssertGreaterThan(box.minX, list.minX)
            XCTAssertLessThan(box.maxX, list.maxX)
            XCTAssertEqual(box.minX, filter.minX, accuracy: 1)
            XCTAssertEqual(box.maxX, filter.maxX, accuracy: 1)
        }
        checkInsets()
        capture("Threads sidebar")
        hinge.angle = 0
        XCTAssertTrue(control("Threads sidebar width").waitForNonExistence(timeout: 6))
        checkInsets()
        capture("Threads folded")
        hinge.angle = .pi
        XCTAssertTrue(control("Threads sidebar width").waitForExistence(timeout: 6))
        tap("Chats")
        let inline = control(name)
        XCTAssertTrue(inline.wait(for: \.isSelected, toEqual: true, timeout: 5))
        capture("Chats inline")
    }

    func testSidebar() async throws {
        guard #available(iOS 27.1, *), let hinge = XCUIDevice.shared.hinge else {
            throw XCTSkip("Requires a folding simulator")
        }
        hinge.angle = .pi
        XCUIDevice.shared.orientation = .portrait
        let body = ["actor":"bot:cedar", "client":"fixture", "text":"Trail conditions"]
        var ids = [Int]()
        for index in 1...22 {
            let root = try await api("chats/1/messages", body)
            let mid = try XCTUnwrap(root["id"] as? Int)
            let result = try await api("chats/1/messages/\(mid)/thread", ["title":"Valley route \(index)"])
            let id = try XCTUnwrap(result["id"] as? Int)
            try await api("chats/\(id)/messages", body)
            ids.append(id)
        }
        connect()
        tap("chat-1")
        tap("Threads")
        let grip = control("Threads sidebar width")
        let main = control("compose-chat-1")
        let list = control("thread-list")
        XCTAssertTrue(grip.waitForExistence(timeout: 5))
        XCTAssertEqual(app.sheets.count, 0)
        XCTAssertTrue(main.isHittable)
        XCTAssertLessThan(main.frame.maxX, list.frame.minX)
        // Finish the previous case's draft on the isolated loopback fixture.
        let previous = control("send-chat-1")
        if previous.exists && previous.isHittable {
            previous.tap()
            XCTAssertTrue(previous.waitForNonExistence(timeout: 5))
        }
        main.tap()
        main.typeText("Main draft")
        XCTAssertEqual(main.value as? String, "Main draft")
        tap("Include archived")
        let filter = app.textFields.matching(NSPredicate(format: "label BEGINSWITH 'Filter'")).firstMatch
        filter.tap()
        filter.typeText("Valley")
        XCTAssertTrue(control("thread-\(ids.last!)").waitForExistence(timeout: 5))
        filter.typeText("\n")
        XCTAssertTrue(app.keyboards.firstMatch.waitForNonExistence(timeout: 4))
        // Stop in the middle so the test measures the scroll offset, independent
        // of the bottom safe area as the reply keyboard disappears.
        let start = list.coordinate(withNormalizedOffset: CGVector(dx: 0.6, dy: 0.75))
        start.press(forDuration: 0.1, thenDragTo: start.withOffset(CGVector(dx: 0, dy: -220)),
                    withVelocity: .slow, thenHoldForDuration: 0.4)
        XCTAssertFalse(control("thread-\(ids.last!)").isHittable)
        let row = try XCTUnwrap(ids.map { control("thread-\($0)") }.first { $0.isHittable && $0.frame.midY < list.frame.midY })
        let y = row.frame.minY
        let reply = control("compose-chat-" + row.identifier.dropFirst(7))
        row.tap()
        XCTAssertTrue(reply.waitForExistence(timeout: 5))
        reply.tap()
        reply.typeText("Packing list")
        tap("Back to threads")
        XCTAssertEqual(filter.value as? String, "Valley")
        XCTAssertTrue(app.staticTexts["Including archived threads"].exists)
        XCTAssertEqual(row.frame.minY, y, accuracy: 2)
        row.tap()
        XCTAssertEqual(reply.value as? String, "Packing list")
        XCTAssertEqual(main.value as? String, "Main draft")
        hinge.angle = 0
        XCTAssertTrue(grip.waitForNonExistence(timeout: 6))
        XCTAssertTrue(reply.isHittable)
        hinge.angle = .pi
        XCTAssertTrue(grip.waitForExistence(timeout: 6))
        tap("Back to threads")
        hinge.angle = 0
        XCTAssertTrue(grip.waitForNonExistence(timeout: 6))
        XCTAssertTrue(control("Close threads").isHittable)
        hinge.angle = .pi
        XCTAssertTrue(grip.waitForExistence(timeout: 6))
        let center = CGVector(dx: 0.5, dy: 0.5)
        func drag(_ point: XCUICoordinate, _ dx: CGFloat) {
            point.press(forDuration: 0.12, thenDragTo: point.withOffset(CGVector(dx: dx, dy: 0)))
        }
        let initial = grip.frame.midX
        drag(grip.coordinate(withNormalizedOffset: center), -200)
        XCTAssertEqual(grip.frame.midX, 320, accuracy: 2)
        app.terminate()
        app.launch()
        tap("chat-1")
        tap("Threads")
        XCTAssertEqual(grip.frame.midX, 320, accuracy: 2)
        drag(grip.coordinate(withNormalizedOffset: center), 345)
        XCTAssertEqual(grip.frame.midX, 2 * initial - 320, accuracy: 2)
        hinge.angle = .pi / 2
        XCTAssertTrue(grip.waitForNonExistence(timeout: 6))
        let edge = list.frame.minX
        drag(app.coordinate(withNormalizedOffset: center), -100)
        XCTAssertEqual(list.frame.minX, edge, accuracy: 2)
        hinge.angle = .pi
        XCTAssertTrue(grip.waitForExistence(timeout: 6))
        XCTAssertEqual(grip.frame.midX, 2 * initial - 320, accuracy: 2)
        grip.doubleTap()
        XCTAssertEqual(grip.frame.midX, initial, accuracy: 2)
        tap("Threads")
        XCTAssertTrue(grip.waitForNonExistence(timeout: 4))
    }
}

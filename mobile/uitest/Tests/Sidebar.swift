import XCTest

extension ChatTests {
    // Measure the drawn glyph inside the hit target. The badge can cover its
    // top edge, so compare the unobstructed lower half as the count changes.
    private func ink(_ button: XCUIElement, lowerHalf: Bool = false) throws -> CGRect {
        let image = try XCTUnwrap(button.screenshot().image.cgImage)
        let w = image.width, h = image.height
        let gray = try XCTUnwrap(CGContext(data: nil, width: w, height: h, bitsPerComponent: 8,
            bytesPerRow: w, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue))
        gray.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
        let pixels = try XCTUnwrap(gray.data).assumingMemoryBound(to: UInt8.self)
        var bounds = CGRect.null
        for y in (lowerHalf ? h / 2 : 0)..<h {
            for x in 0..<w where abs(Int(pixels[y * w + x]) - Int(pixels[0])) > 120 {
                bounds = bounds.union(CGRect(x: x, y: y, width: 1, height: 1))
            }
        }
        XCTAssertFalse(bounds.isNull)
        let frame = button.frame
        return bounds.applying(CGAffineTransform(scaleX: frame.width / CGFloat(w), y: frame.height / CGFloat(h)))
            .offsetBy(dx: frame.minX, dy: frame.minY)
    }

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
        let glyph = try ink(button, lowerHalf: true)
        XCTAssertEqual(try ink(button).midX, try ink(control("Canvas")).midX, accuracy: 1)
        let plain = try ink(button)
        let reply = ["actor": "bot:cedar", "client": "fixture", "text": "Clear skies"]
        try await api("chats/\(id)/messages", reply)
        check("Threads, 1 unread")
        XCTAssertEqual(initial, button.frame)
        XCTAssertEqual(try ink(button, lowerHalf: true), glyph)
        // The dot extends above the glyph while leaving its lower strokes fixed.
        XCTAssertLessThan(try ink(button).minY, plain.minY)
        capture("Threads folded 1")
        try await api("chats/1/messages", ["actor": "bot:cedar", "client": "fixture", "text": "Trail map ready"])
        XCTAssertTrue(app.staticTexts["Trail map ready"].waitForExistence(timeout: 6))
        XCTAssertEqual(button.label, "Threads, 1 unread")
        for _ in 2...12 { try await api("chats/\(id)/messages", reply) }
        check("Threads, 12 unread")
        XCTAssertEqual(try ink(button, lowerHalf: true), glyph)
        capture("Threads folded 12")
        var last = 0
        for count in 13...100 {
            // Keep both batches under the fixture bot's 60 posts per minute.
            if count == 51 { try await Task.sleep(for: .seconds(61)) }
            let message = try await api("chats/\(id)/messages", reply)
            last = try XCTUnwrap(message["id"] as? Int)
        }
        check("Threads, 100 unread")
        XCTAssertEqual(try ink(button, lowerHalf: true), glyph)
        capture("Threads folded 100")
        hinge.angle = .pi
        XCTAssertTrue(button.wait(for: \.isHittable, toEqual: true, timeout: 6))
        checkTargets(["Canvas", "Threads"])
        capture("Threads unfolded 100")
        try await api("chats/\(id)/read", ["seq": last])
        check("Threads")
        button.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: 0.2)).tap()
        XCTAssertTrue(control("thread-list").waitForExistence(timeout: 6))
        capture("Threads open 0")
        for _ in 1...3 { try await api("chats/\(id)/messages", reply) }
        check("Threads, 3 unread")
        capture("Threads open 3")
        tap("thread-\(id)")
        check("Threads")
    }

    func testThreadMargins() async throws {
        XCUIDevice.shared.orientation = .portrait
        let body = ["actor": "bot:cedar", "client": "fixture", "text": "Meet at the trailhead at nine."]
        let root = try await api("chats/1/messages", body)
        let mid = try XCTUnwrap(root["id"] as? Int)
        let thread = try await api("chats/1/messages/\(mid)/thread", ["title": "Saturday hike"])
        let id = try XCTUnwrap(thread["id"] as? Int)
        try await api("chats/\(id)/messages", ["actor": "bot:cedar", "client": "fixture", "text": "I'll bring the map."])
        connect()
        tap("chat-1")
        tap("Threads")
        func check(_ name: String) throws {
            let threadList = control("thread-list")
            let row = threadList.buttons["thread-\(id)"]
            XCTAssertTrue(row.waitForExistence(timeout: 6))
            checkTargets(["New thread", "Include archived"])
            let list = threadList.frame
            let avatar = control("thread-avatar").frame
            let filter = control("filter-box").frame
            let title = control("thread-title").frame
            let close = control("Close threads")
            shot(name)
            if close.exists {
                checkTargets(["Close threads"])
                XCTAssertEqual(try ink(close).minX, list.minX + 16, accuracy: 1)
                XCTAssertEqual(title.minX, close.frame.maxX, accuracy: 1)
            } else {
                XCTAssertEqual(title.minX, avatar.minX, accuracy: 1)
                XCTAssertEqual(title.minX, filter.minX, accuracy: 1)
            }
            XCTAssertEqual(avatar.minX, list.minX + 16, accuracy: 1)
            for frame in [filter, row.frame] {
                XCTAssertEqual(frame.minX, avatar.minX, accuracy: 1)
                XCTAssertEqual(frame.maxX, list.maxX - 16, accuracy: 1)
            }
        }
        if #available(iOS 27.1, *), let hinge = XCUIDevice.shared.hinge {
            for folded in [false, true] {
                hinge.angle = folded ? 0 : .pi
                try await Task.sleep(for: .seconds(1))
                try check(folded ? "Folded Threads" : "Unfolded Threads")
            }
            hinge.angle = .pi
        } else {
            try check("Threads pane")
        }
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
        XCTAssertTrue(control("Threads").isHittable)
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

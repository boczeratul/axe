import XCTest

extension ChatTests {
    func testBubbleLayout() async throws {
        if #available(iOS 27.1, *) { XCUIDevice.shared.hinge?.angle = .pi }
        // Use the first direct chat on the isolated server.
        let direct = try await api("chats/1")
        let members = try XCTUnwrap(direct["members"] as? [[String: Any]])
        let sender = try XCTUnwrap(members.compactMap { $0["principal"] as? String }.first { $0.hasPrefix("bot:") })
        let main = try XCTUnwrap(direct["id"] as? Int)
        let post = "chats/\(main)/messages"
        // Give the list room to scroll even on the unfolded display.
        for _ in 0..<6 {
            try await api(post, ["actor": sender, "text": "Trail marker", "client": "fixture"])
        }
        let root = try await api(post, ["actor": sender, "text": "Trail notes", "client": "fixture"])
        let message = try XCTUnwrap(root["id"] as? Int)
        let result = try await api("\(post)/\(message)/thread", ["title": "Trail notes"])
        let thread = try XCTUnwrap(result["id"] as? Int)
        let text = """
        山區步道的 **weather report** 現在已更新，週末請留意路況。Use the `route` command.

        - **North** 北邊有一條新的路線
        - South 南邊仍在施工中

        ```sh
        route --all
        ```

        詳細資訊見 [完整報告](doc:trails/reviews/seasonal/weather-report-december.md)
        """
        var ids = [Int]()
        try await api("chats/\(thread)/messages", ["actor": sender, "text": "Start here", "client": "fixture"])
        connect()
        tap("chat-\(main)")
        let pill = control("pill-\(thread)")
        XCTAssertTrue(pill.waitForExistence(timeout: 8))
        let history = control("history-\(main)")
        let composer = control("composer-chat-\(main)")
        XCTAssertTrue(composer.waitForExistence(timeout: 5))
        // XCUIApplication reports the physical display axes across Duo rotations.
        // Measure both edges in the application's content coordinates.
        let gap = control("app-root").frame.maxY - composer.frame.maxY
        XCTAssertGreaterThanOrEqual(gap, 8)
        XCTAssertLessThanOrEqual(gap, 17)
        let edge = history.frame.maxY
        XCTAssertLessThanOrEqual(pill.frame.maxY, edge - 27)
        // Stop the drag before lifting, then tap inside the bottom gradient.
        let start = history.coordinate(withNormalizedOffset: CGVector(dx: 0.7, dy: 0.4))
        let end = start.withOffset(CGVector(dx: 0, dy: edge - pill.frame.midY - 20))
        start.press(forDuration: 0.1, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.6)
        let point = CGPoint(x: pill.frame.midX, y: edge - 17)
        XCTAssertTrue(pill.frame.contains(point), "Reply button \(pill.frame) must cover \(point)")
        // Use the button's coordinate space across hinge orientations.
        pill.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
            .withOffset(CGVector(dx: 0, dy: point.y - pill.frame.midY)).tap()
        XCTAssertTrue(control("compose-chat-\(thread)").waitForExistence(timeout: 8))
        for chat in [main, thread] {
            let row = try await api("chats/\(chat)/messages", ["actor": sender, "text": text, "client": "fixture"])
            ids.append(try XCTUnwrap(row["id"] as? Int))
            try await api("chats/\(chat)/messages", ["actor": sender, "text": "Next stop", "client": "fixture"])
        }
        XCTAssertTrue(control("time-\(ids[1])").waitForExistence(timeout: 8))
        capture("Code blocks in conversation")
        for id in app.frame.width >= 640 ? ids : [ids[1]] {
            // Measure the natural gaps with all Markdown visible.
            let toggle = control("toggle-\(id)")
            if toggle.exists && toggle.label == "Show more" { toggle.tap() }
            let bubble = control("bubble-\(id)")
            let time = control("time-\(id)")
            XCTAssertEqual(time.frame.minY - bubble.frame.minY, 10, accuracy: 1)
            // The final reference follows the Markdown. Check both gaps independently.
            let link = bubble.descendants(matching: .any)["doc:trails/reviews/seasonal/weather-report-december.md"]
            XCTAssertEqual(bubble.frame.maxY - link.frame.maxY, 10, accuracy: 1)
            let paragraph = bubble.staticTexts.containing(NSPredicate(format: "label BEGINSWITH '詳細資訊'")).firstMatch
            XCTAssertEqual(link.frame.minY - paragraph.frame.maxY, 4, accuracy: 1)
        }
    }
}

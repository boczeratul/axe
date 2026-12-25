import XCTest

extension ChatTests {
    func testBubbleLayout() async throws {
        if #available(iOS 27.1, *) { XCUIDevice.shared.hinge?.angle = .pi }
        // The isolated server starts with a single direct chat.
        let direct = try await api("chats/1")
        let members = try XCTUnwrap(direct["members"] as? [[String: Any]])
        let sender = try XCTUnwrap(members.compactMap { $0["principal"] as? String }.first { $0.hasPrefix("bot:") })
        let main = try XCTUnwrap(direct["id"] as? Int)
        let post = "chats/\(main)/messages"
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
        for chat in [main, thread] {
            let row = try await api("chats/\(chat)/messages", ["actor": sender, "text": text, "client": "fixture"])
            ids.append(try XCTUnwrap(row["id"] as? Int))
            try await api("chats/\(chat)/messages", ["actor": sender, "text": "Next stop", "client": "fixture"])
        }
        connect()
        tap("chat-\(main)")
        tap("Threads")
        tap("thread-\(thread)")
        XCTAssertTrue(control("time-\(ids[1])").waitForExistence(timeout: 8))
        capture("Code blocks in conversation")
        for id in app.frame.width >= 640 ? ids : [ids[1]] {
            let bubble = control("bubble-\(id)")
            let time = control("time-\(id)")
            XCTAssertEqual(time.frame.minY - bubble.frame.minY, 10, accuracy: 1)
            // The final reference follows the Markdown. Check both gaps independently.
            let link = bubble.descendants(matching: .any)["doc:trails/reviews/seasonal/weather-report-december.md"]
            XCTAssertEqual(bubble.frame.maxY - link.frame.maxY, 10, accuracy: 1)
            let paragraph = bubble.staticTexts.containing(NSPredicate(format: "label BEGINSWITH '詳細資訊'")).firstMatch
            XCTAssertEqual(link.frame.minY - paragraph.frame.maxY, 6, accuracy: 1)
        }
    }
}

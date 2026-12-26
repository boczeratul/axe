import XCTest

extension ChatTests {
    func testReferences() async throws {
        guard #available(iOS 27.1, *), let hinge = XCUIDevice.shared.hinge else {
            throw XCTSkip("Requires a folding simulator")
        }
        hinge.angle = .pi
        let title = "Map the trail"
        let detail = "Mark the stream crossings before Saturday’s walk."
        let task = try await api("tasks", ["title":title, "detail":detail, "owner":"bot:cedar", "labels":[]])
        let id = try XCTUnwrap(task["id"] as? Int)
        let ref = "task:\(id)"
        let message = try await api("chats/1/messages", ["actor":"bot:cedar", "client":"fixture",
            "text":"The route is ready for review.", "refs":[ref]])
        let mid = try XCTUnwrap(message["id"] as? Int)
        connect()
        tap("chat-1")
        let card = control(ref)
        func waitForState(_ state: String) async {
            let match = NSPredicate(format:"label CONTAINS %@ AND label CONTAINS %@", title, state)
            await fulfillment(of: [XCTNSPredicateExpectation(predicate:match, object:card)], timeout:10)
        }
        await waitForState("pending")
        checkTargets([ref])
        hinge.angle = 0
        try await Task.sleep(for:.seconds(1))
        shot("Folded card")
        let height = card.frame.height
        try await api("tasks/\(id)", ["state":"done"], method:"PATCH")
        await waitForState("done")
        XCTAssertEqual(card.frame.height, height, accuracy:1)
        tap(ref)
        XCTAssertTrue(app.staticTexts[detail].waitForExistence(timeout:6))
        XCTAssertTrue(app.staticTexts[title].exists)
        XCTAssertTrue(control("Open in pane").exists)
        shot("Task preview")
        tap("Close preview")
        let thread = try await api("chats/1/messages/\(mid)/thread", ["title":"Trail review"])
        let tid = try XCTUnwrap(thread["id"] as? Int)
        try await api("chats/\(tid)/messages", ["actor":"bot:cedar","client":"fixture",
            "text":"I’ve added the crossings.", "refs":[ref]])
        hinge.angle = .pi
        tap("Threads")
        tap("thread-\(tid)")
        XCTAssertTrue(control("compose-chat-\(tid)").waitForExistence(timeout:6))
        let grip = control("Threads sidebar width")
        let start = grip.coordinate(withNormalizedOffset:CGVector(dx:0.5,dy:0.4))
        start.press(forDuration:0.15, thenDragTo:start.withOffset(CGVector(dx:260,dy:0)))
        try await Task.sleep(for:.seconds(1))
        XCTAssertEqual(control("history-\(tid)").frame.width, 320, accuracy:2)
        shot("Split cards")
        let cards = app.descendants(matching:.any).matching(identifier:ref).allElementsBoundByIndex
        XCTAssertGreaterThanOrEqual(cards.count, 2)
        let reply = try XCTUnwrap(cards.last)
        reply.tap()
        XCTAssertTrue(app.staticTexts[detail].waitForExistence(timeout:6))
        tap("Close preview")
        try await api("chats/\(tid)/messages", ["actor":"bot:cedar","client":"fixture",
            "text":"Related work", "refs":["task:9001","bot:cedar","chat:1","task:9002","task:9003","task:9004"]])
        tap("+2 more")
        let missing = control("task:9004")
        XCTAssertTrue(missing.waitForExistence(timeout:6))
        XCTAssertTrue(missing.wait(for: \.isEnabled, toEqual:false, timeout:6))
        XCTAssertTrue(missing.label.contains("Not found"))
        shot("Reference chips")
    }
}

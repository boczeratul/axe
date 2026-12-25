import XCTest
@testable import Axe

final class AxeTests: XCTestCase {
    private let json = """
    {"id":8,"chat_id":3,"sender":"bot:meadow","text":"Hello","at":"2026-05-01T01:02:03Z",
     "thread":{"chat_id":4,"reply_count":2,"unread":1},
     "flags":{"buttons":[["Yes","yes"]]},"refs":[{"kind":"chat","id":"4"},"task:3"],
     "attachments":[{"name":"map.png","mime":"image/png","sha256":"abc","size":60}]}
    """

    private func frame(_ text: String) throws -> Frame {
        try Client.decode(Data(text.utf8))
    }

    func testWireMessageAndFrames() throws {
        let message: Message = try Client.decode(Data(json.utf8))
        XCTAssertEqual(message.thread?.replyCount, 2)
        XCTAssertEqual(message.flags?.buttons?.first?.last, "yes")
        XCTAssertEqual(message.attachments?.first?.mime, "image/png")
        XCTAssertEqual(message.refs?.map(\.id), ["4", "3"])
        let event = try frame(#"{"type":"message","chat_id":3,"message":\#(json)}"#)
        XCTAssertEqual(event.message?.sender, "bot:meadow")
        XCTAssertEqual(event.chatId, 3)
    }

    func testReplayAndDedupe() throws {
        var feed = Feed()
        feed.receive(try frame(#"{"type":"hello","last":100}"#))
        XCTAssertNil(feed.after)
        let event = try frame(#"{"type":"message","message":\#(json)}"#)
        feed.receive(event)
        XCTAssertEqual(feed.after, 8)
        feed.receive(try frame(#"{"type":"ready","last":10}"#))
        feed.receive(event)
        XCTAssertEqual(feed.after, 10)
        let client = Client(base: URL(string: "https://example.invalid")!, token: "")
        let url = try client.socket(after: feed.after).originalRequest?.url
        XCTAssertEqual(url?.absoluteString, "wss://example.invalid/api/chat/ws?after=10")
        var history = History()
        let message = try XCTUnwrap(event.message)
        history.merge([message, message])
        let edited: Message = try Client.decode(Data(json.replacingOccurrences(of: "Hello", with: "Edited").utf8))
        history.merge([edited])
        XCTAssertEqual(history.messages.map(\.text), ["Edited"])
    }

    func testPairingAndOriginValidation() throws {
        let code = "axe_p_" + String(repeating: "a", count: 43)
        let link = try Pairing("axe-desktop://connect?server=example.invalid&pair=\(code)")
        XCTAssertEqual(link.server.absoluteString, "https://example.invalid")
        XCTAssertThrowsError(try Pairing("axe-desktop://connect?server=x&pair=invalid"))
        XCTAssertThrowsError(try Client.server("https://user@example.invalid"))
        XCTAssertThrowsError(try Client.server("https://example.invalid?key=never"))
    }

    @MainActor func testFailedSendRetainsKeyForRetry() async throws {
        let client = Client(base: URL(string: "http://127.0.0.1:1")!, token: "")
        let store = Workspace(client: client, chats: [])
        let lane = Lane.chat(3)
        store.drafts[lane.key] = Draft(text: "First")
        defer { store.drafts[lane.key] = nil }
        await store.send(lane)
        let delivery = try XCTUnwrap(store.failures[lane])
        XCTAssertEqual(delivery.body["client"] as? String, "axe_ios_app")
        XCTAssertNotNil(delivery.body["client_version"])
        await store.send(lane, retry: true)
        XCTAssertEqual(store.failures[lane]?.body["idempotency_key"] as? String, delivery.key)
        store.drafts[lane.key]?.text = "Changed"
        await store.send(lane, retry: true)
        XCTAssertNotEqual(store.failures[lane]?.key, delivery.key)
    }

    @MainActor func testDraftThreadAndWidthChanges() throws {
        let client = Client(base: URL(string: "https://example.invalid")!, token: "")
        let store = Workspace(client: client, chats: [])
        store.main = 3
        store.reply(to: try Client.decode(Data(json.utf8)))
        let lane = Lane.reply(parent: 3, root: 8)
        XCTAssertEqual(store.thread, lane)
        XCTAssertNil(lane.chatID)
        XCTAssertTrue(store.chats.isEmpty)
        store.drafts[lane.key] = Draft(text: "Thread draft")
        store.drafts["chat-3"] = Draft(text: "Main draft")
        defer { store.drafts[lane.key] = nil; store.drafts["chat-3"] = nil }
        store.anchors[.chat(3)] = 8
        for (width, columns) in [(466, 1), (669, 2), (951, 2), (1194, 3), (390, 1)] {
            XCTAssertEqual(Columns(width: CGFloat(width)).rawValue, columns)
            XCTAssertEqual(store.main, 3)
            XCTAssertEqual(store.thread, lane)
            XCTAssertEqual(store.drafts[lane.key]?.text, "Thread draft")
            XCTAssertEqual(store.drafts["chat-3"]?.text, "Main draft")
            XCTAssertEqual(store.anchors[.chat(3)], 8)
        }
    }
}

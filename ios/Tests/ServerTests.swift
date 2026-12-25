import XCTest
@testable import Axe

// Only test-simulator.sh supplies this port. Never use a configured account.
final class ServerTests: XCTestCase {
    @MainActor func testPairingFilesButtonsAndThreadLifecycle() async throws {
        guard let port = ProcessInfo.processInfo.environment["AXE_FIXTURE_PORT"].flatMap(Int.init),
              (1024...65535).contains(port) else { throw XCTSkip("Requires the temporary server.") }
        let base = try XCTUnwrap(URL(string: "http://127.0.0.1:\(port)"))
        let guest = Client(base: base, token: "")
        let chats = try await guest.chats()
        let parent = try XCTUnwrap(chats.first { $0.name == "meadow" && !$0.isThread })
        struct Code: Decodable { let code: String }
        let code: Code = try await guest.request("tokens/pairing", "POST", [:])
        let link = try Pairing("axe-desktop://connect?server=\(base.absoluteString)&pair=\(code.code)")
        let client = try await Client.redeem(link)
        do {
            _ = try await Client.redeem(link)
            XCTFail("Pairing codes must be single use")
        } catch Failure.pairing { }

        let data = Data("Sample trail guide".utf8)
        let file = try await client.upload(data, name: "guide.txt", mime: "text/plain")
        let received = try await client.download(file)
        XCTAssertEqual(received, data)
        let store = Workspace(client: client, chats: chats)
        store.select(parent)
        let main = Lane.chat(parent.id)
        defer { store.drafts[main.key] = nil }
        var body = Delivery(draft: Draft(text: "Route?", files: [file])).body
        body["buttons"] = [["Ridge", "ridge"]]
        let root: Message = try await client.request("chats/\(parent.id)/messages", "POST", body)
        let repeated: Message = try await client.request("chats/\(parent.id)/messages", "POST", body)
        XCTAssertEqual(repeated.id, root.id)
        XCTAssertEqual(root.attachments?.first?.name, "guide.txt")
        await store.load(parent.id)
        await store.press(root, data: "ridge")
        XCTAssertEqual(store.histories[parent.id]?.messages.last?.flags?.press?.message, root.id)
        store.reply(to: root)
        let pending = try XCTUnwrap(store.thread)
        XCTAssertNil(pending.chatID)
        store.drafts[pending.key] = Draft(text: "First reply")
        await store.send(pending)
        let threadID = try XCTUnwrap(store.thread?.chatID)
        XCTAssertNil(store.drafts[pending.key])
        let thread = try XCTUnwrap(store.chat(threadID))
        await store.change(thread, ["title": "Directions"])
        XCTAssertEqual(store.chat(threadID)?.name, "Directions")
        for archived in [true, false, true] {
            await store.change(thread, ["archived": archived])
            XCTAssertEqual(store.chat(threadID)?.archived, archived)
        }
        await store.edit(root, fields: ["text": "New route"])
        XCTAssertEqual(store.message(root.id, in: parent.id)?.text, "New route")
        await store.edit(root, fields: ["delete": true])
        XCTAssertEqual(store.message(root.id, in: parent.id)?.flags?.deleted, true)
        let start = Lane.start(parent: parent.id)
        store.thread = start
        store.drafts[start.key] = Draft(text: "What time?", title: "Timing")
        await store.send(start)
        let created = try XCTUnwrap(store.chat(store.thread?.chatID))
        XCTAssertEqual(created.name, "Timing")
        XCTAssertNotNil(created.rootMessageId)
        await store.change(created, ["archived": true])
        XCTAssertNil(store.error)
    }
}

import Foundation

struct Chat: Decodable, Identifiable {
    struct Member: Decodable { let principal: String }
    let id: Int
    let title, kind, status, updatedAt: String
    let archivedAt: String?
    let lastMessage, parentChatId, rootMessageId: Int?
    let members: [Member]
    var unread: Int

    var archived: Bool { archivedAt != nil }
    var isThread: Bool { kind == "thread" }
    var bots: [String] { members.compactMap { $0.principal.botName } }
    var name: String { title.isEmpty ? bots.joined(separator: " & ") : title }
    func includes(_ principal: String) -> Bool { members.contains { $0.principal == principal } }
    static func recent(_ a: Self, _ b: Self) -> Bool {
        if (a.unread > 0) != (b.unread > 0) { return a.unread > 0 }
        return (a.updatedAt, a.id) > (b.updatedAt, b.id)
    }
}

extension String {
    var botName: String? { hasPrefix("bot:") ? String(dropFirst(4)) : nil }
    var trimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
}

struct Bot: Decodable {
    let name: String
    let state: String?
    let archived: Bool?
}

struct Attachment: Codable, Hashable {
    let sha256, name: String
    let mime: String?
    let size: Int?
}

struct Reference: Decodable {
    let kind, id: String
    init(from decoder: Decoder) throws {
        if let raw = try? decoder.singleValueContainer().decode(String.self) {
            let parts = raw.split(separator: ":", maxSplits: 1)
            kind = String(parts.first ?? "")
            id = String(parts.last ?? "")
        } else {
            enum Key: CodingKey { case kind, id }
            let values = try decoder.container(keyedBy: Key.self)
            kind = try values.decode(String.self, forKey: .kind)
            if let number = try? values.decode(Int.self, forKey: .id) {
                id = String(number)
            } else {
                id = try values.decode(String.self, forKey: .id)
            }
        }
    }
}

struct Message: Decodable, Identifiable {
    struct Summary: Decodable { let chatId, replyCount, unread: Int }
    struct Press: Decodable { let message: Int; let data: String; let label: String? }
    struct Form: Decodable { let link, purpose, state: String }
    struct Flags: Decodable {
        let buttons: [[String]]?
        let editedAt: String?
        let deleted: Bool?
        let press: Press?
        let form: Form?
    }
    let id, chatId: Int
    let sender, text, at: String
    let flags: Flags?
    let attachments: [Attachment]?
    let refs: [Reference]?
    let replyTo: Int?
    let thread: Summary?

    var displayText: String {
        if flags?.deleted == true { return "Message deleted" }
        return flags?.press?.label ?? (text.isEmpty ? attachments?.first?.name ?? "" : text)
    }
}

struct Frame: Decodable {
    let type: String
    let last, chatId, parentChatId, rootMessageId: Int?
    let message: Message?
    let principal: String?
}

// Only ordered socket deliveries advance the global cursor. A REST send can
// return before an unrelated lower id has reached this device.
struct Feed {
    private(set) var after: Int?
    mutating func receive(_ event: Frame) {
        switch event.type {
        case "ready": after = max(after ?? 0, event.last ?? 0)
        case "message": after = max(after ?? 0, event.message?.id ?? 0)
        default: break
        }
    }
}

struct History {
    var messages: [Message] = []
    var hasMore = true
    var loaded = false

    mutating func merge(_ additions: [Message]) {
        var byID = Dictionary(uniqueKeysWithValues: messages.map { ($0.id, $0) })
        for message in additions { byID[message.id] = message }
        messages = byID.values.sorted { $0.id < $1.id }
    }
}

enum Lane: Hashable {
    case chat(Int)
    case reply(parent: Int, root: Int)
    case start(parent: Int)

    var chatID: Int? {
        if case let .chat(id) = self { return id }
        return nil
    }

    var key: String {
        switch self {
        case .chat(let id): return "chat-\(id)"
        case .reply(let parent, let root): return "reply-\(parent)-\(root)"
        case .start(let parent): return "start-\(parent)"
        }
    }
}

struct Draft: Codable, Equatable {
    var text = ""
    var files: [Attachment] = []
    var reply: Int?
    var title = ""
    var empty: Bool { text.trimmed.isEmpty && files.isEmpty }
}

struct Delivery {
    let draft: Draft
    let key = UUID().uuidString
    var body: [String: Any] {
        var result = Client.stamp(key)
        result["text"] = draft.text.trimmed
        result["attachments"] = draft.files.map { file in
            ["sha256": file.sha256, "name": file.name, "mime": file.mime ?? "application/octet-stream",
             "size": file.size ?? 0] as [String: Any]
        }
        result["reply_to"] = draft.reply
        if !draft.title.trimmed.isEmpty { result["title"] = draft.title.trimmed }
        return result
    }
}

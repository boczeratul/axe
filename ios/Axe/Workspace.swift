import SwiftUI

enum Columns: Int {
    case compact = 1, split, expanded
    init(width: CGFloat) {
        self = width >= 1000 ? .expanded : width >= 640 ? .split : .compact
    }
}

@MainActor @Observable
final class Workspace {
    let client: Client
    var principal = "owner"
    var chats: [Chat]
    var bots: [Bot] = []
    var main: Int?
    var thread: Lane?
    var drawer = false
    var browser: Chat?
    var error: String?
    var status = "Connecting…"
    var expired = false
    var histories: [Int: History] = [:]
    var quotes: [Int: Message] = [:]
    var jump: Int?
    var drafts: [String: Draft] {
        didSet { persist() }
    }
    var failures: [Lane: Delivery] = [:]
    var sending: Set<Lane> = []
    var pressing: Set<Int> = []
    var anchors: [Lane: Int] = [:]
    private var feed = Feed()
    private var refreshTask: Task<Void, Never>?
    private var reading: Set<Int> = []
    private var changedRoots: [Int: Int] = [:]
    private var revision = 0
    private var closed = false
    private var lastActivity = Date()

    init(client: Client, chats: [Chat]) {
        self.client = client
        self.chats = chats
        drafts = UserDefaults.standard.data(forKey: "drafts")
            .flatMap { try? JSONDecoder().decode([String: Draft].self, from: $0) } ?? [:]
    }

    private func persist() {
        guard !closed else { return }
        let live = drafts.filter { $0.value != Draft() }
        UserDefaults.standard.set(try? JSONEncoder().encode(live), forKey: "drafts")
    }

    func close() {
        closed = true
        refreshTask?.cancel()
        UserDefaults.standard.removeObject(forKey: "drafts")
    }

    func chat(_ id: Int?) -> Chat? { chats.first { $0.id == id } }
    func children(_ id: Int, archived: Bool = false) -> [Chat] {
        chats.filter { $0.parentChatId == id && ($0.lastMessage != nil || $0.archived)
            && (archived || !$0.archived) }.sorted(by: Chat.recent)
    }
    func select(_ chat: Chat) {
        main = chat.parentChatId ?? chat.id
        thread = chat.isThread ? .chat(chat.id) : nil
        drawer = false
        browser = nil
    }

    func reply(to message: Message) {
        if let existing = children(message.chatId).first(where: { $0.rootMessageId == message.id }) {
            select(existing)
        } else {
            thread = .reply(parent: message.chatId, root: message.id)
        }
    }

    func pair(_ bot: Bot) async {
        do {
            let chat: Chat = try await client.request("chats/pair", "POST", ["with": bot.name])
            update(chat)
            select(chat)
        } catch { report(error) }
    }

    func update(_ chat: Chat) {
        revision += 1
        chats.removeAll { $0.id == chat.id }
        chats.append(chat)
    }

    func change(_ chat: Chat, _ fields: [String: Any]) async {
        do {
            let result: Chat = try await client.request("chats/\(chat.id)", "PATCH", fields)
            update(result)
            if let parent = result.parentChatId { await load(parent) }
        } catch { report(error) }
    }

    func report(_ problem: Error) {
        if Task.isCancelled { return }
        if problem as? Failure == .key { expired = true }
        else { error = problem.localizedDescription }
    }

    func refresh() async {
        let start = revision
        do {
            let list = try await client.chats()
            guard !Task.isCancelled, start == revision else { return }
            chats = list
            if main != nil && chat(main) == nil { main = nil; thread = nil }
            if let id = thread?.chatID, chat(id) == nil { thread = nil }
        } catch { report(error) }
    }

    func load(_ id: Int, older: Bool = false) async {
        struct Page: Decodable { let messages: [Message] }
        let before = older ? histories[id]?.messages.first?.id : nil
        let suffix = before.map { "&before=\($0)" } ?? ""
        do {
            let page: Page = try await client.request("chats/\(id)/messages?limit=50" + suffix)
            guard !Task.isCancelled else { return }
            var history = histories[id] ?? History()
            if older || !history.loaded { history.hasMore = page.messages.count == 50 }
            history.merge(page.messages)
            history.loaded = true
            histories[id] = history
        } catch { report(error) }
    }

    func message(_ id: Int, in chat: Int) -> Message? {
        histories[chat]?.messages.first { $0.id == id } ?? quotes[id]
    }

    func quote(_ id: Int, in chat: Int) async {
        if message(id, in: chat) == nil {
            quotes[id] = try? await client.request("chats/\(chat)/messages/\(id)")
        }
    }

    func locate(_ id: Int, in chat: Int) async {
        while let history = histories[chat], history.hasMore,
              let first = history.messages.first?.id, first > id, !Task.isCancelled {
            await load(chat, older: true)
            if histories[chat]?.messages.first?.id == first { break }
        }
        jump = id
    }

    func read(_ id: Int) async {
        struct Cursor: Decodable { let readSeq: Int }
        guard let chat = chat(id), chat.includes(principal), !reading.contains(id),
              chat.unread > 0, let seq = histories[id]?.messages.last?.id else { return }
        reading.insert(id)
        defer { reading.remove(id) }
        do {
            let _: Cursor = try await client.request("chats/\(id)/read", "POST", ["seq": seq])
            if let i = chats.firstIndex(where: { $0.id == id }), (chats[i].lastMessage ?? 0) <= seq {
                chats[i].unread = 0
            }
        } catch { report(error) }
    }

    private func accept(_ message: Message) {
        if histories[message.chatId] != nil {
            histories[message.chatId]?.merge([message])
        }
        if quotes[message.id] != nil { quotes[message.id] = message }
    }

    func send(_ lane: Lane, retry: Bool = false) async {
        let draft = drafts[lane.key] ?? Draft()
        guard !draft.empty, sending.insert(lane).inserted else { return }
        defer { sending.remove(lane) }
        let previous = failures[lane]
        let delivery: Delivery
        if retry, let previous, previous.draft == draft { delivery = previous }
        else { delivery = Delivery(draft: draft) }
        do {
            let destination: Int
            var opened: Chat?
            switch lane {
            case .start(let parent):
                struct Started: Decodable { let thread: Chat; let message: Message }
                let result: Started = try await client.request("chats/\(parent)/threads", "POST", delivery.body)
                accept(result.message)
                opened = result.thread
                destination = result.thread.id
            case .reply(let parent, let root):
                let chat: Chat = try await client.request("chats/\(parent)/messages/\(root)/thread", "POST", [:])
                destination = chat.id
                opened = chat
            case .chat(let id): destination = id
            }
            if case .start = lane {
                // The atomic endpoint already posted the root in the parent.
            } else {
                let sent: Message = try await client.request("chats/\(destination)/messages", "POST", delivery.body)
                histories[destination, default: History()].merge([sent])
            }
            if let opened {
                update(opened)
                if thread == lane { thread = .chat(opened.id) }
                if let parent = opened.parentChatId { await load(parent) }
            }
            if drafts[lane.key] == draft { drafts[lane.key] = nil }
            failures[lane] = nil
        } catch {
            failures[lane] = delivery
            if error as? Failure == .key { expired = true }
        }
    }

    func press(_ message: Message, data: String) async {
        guard pressing.insert(message.id).inserted else { return }
        defer { pressing.remove(message.id) }
        var body = Client.stamp(UUID().uuidString)
        body["data"] = data
        do {
            let reply: Message = try await client.request("chats/\(message.chatId)/messages/\(message.id)/press", "POST", body)
            accept(reply)
        } catch { report(error) }
    }

    func edit(_ message: Message, fields: [String: Any]) async {
        do {
            let updated: Message = try await client.request("chats/\(message.chatId)/messages/\(message.id)", "PATCH", fields)
            accept(updated)
        } catch { report(error) }
    }

    private func scheduleRefresh() {
        guard refreshTask == nil else { return }
        refreshTask = Task {
            try? await Task.sleep(for: .milliseconds(150))
            refreshTask = nil
            guard !Task.isCancelled else { return }
            await refresh()
            let roots = changedRoots
            changedRoots.removeAll()
            for (root, parent) in roots where message(root, in: parent) != nil {
                if let updated: Message = try? await client.request("chats/\(parent)/messages/\(root)") {
                    accept(updated)
                }
            }
        }
    }

    private func receive(_ frame: Frame) {
        feed.receive(frame)
        if frame.type == "hello", let who = frame.principal { principal = who }
        if let message = frame.message { accept(message) }
        if let root = frame.rootMessageId, let parent = frame.parentChatId {
            changedRoots[root] = parent
        }
        if frame.type == "chat_removed", let id = frame.chatId {
            histories[id] = nil
            quotes = quotes.filter { $0.value.chatId != id }
            chats.removeAll { $0.id == id }
        }
        if frame.type == "ready" {
            status = ""
            Task {
                await refresh()
                bots = (try? await client.request("bots")) ?? []
                for id in [main, thread?.chatID].compactMap({ $0 }) { await load(id) }
            }
        } else if frame.type != "hello" { scheduleRefresh() }
    }

    private func listen(_ socket: URLSessionWebSocketTask) async throws {
        lastActivity = Date()
        socket.resume()
        let monitor = Task {
            while !Task.isCancelled {
                try await Task.sleep(for: .seconds(15))
                if Date().timeIntervalSince(lastActivity) >= 45 {
                    socket.cancel(with: .goingAway, reason: nil)
                    return
                }
                socket.sendPing { problem in
                    if problem == nil { Task { @MainActor in self.lastActivity = Date() } }
                }
            }
        }
        defer { monitor.cancel() }
        try await withTaskCancellationHandler {
            while !Task.isCancelled {
                let data: Data
                switch try await socket.receive() {
                case .string(let text): data = Data(text.utf8)
                case .data(let bytes): data = bytes
                @unknown default: continue
                }
                lastActivity = Date()
                receive(try Client.decode(data))
            }
        } onCancel: { socket.cancel(with: .goingAway, reason: nil) }
    }

    func run() async {
        var delay = 1
        while !Task.isCancelled && !closed && !expired {
            do {
                let socket = try client.socket(after: feed.after)
                do { try await listen(socket) }
                catch {
                    let code = socket.closeCode.rawValue
                    socket.cancel(with: .goingAway, reason: nil)
                    guard !Task.isCancelled else { return }
                    if code == 4004 { expired = true; return }
                    if code == 4000 { await refresh() }
                    if status.isEmpty { delay = 1 }
                    status = "Can’t reach server · Reconnecting…"
                    // A handshake can fail before the server sends a close code.
                    do { _ = try await client.chats() }
                    catch Failure.key { expired = true; return }
                    catch { }
                }
            } catch { report(error); return }
            try? await Task.sleep(for: .seconds(delay))
            delay = min(30, delay * 2)
        }
    }
}

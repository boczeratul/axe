import SwiftUI

struct Rail: View {
    @Bindable var store: Workspace
    let disconnect: () -> Void
    @State private var search = ""
    @State private var archived = false
    @State private var collapsed: Set<Int> = []
    @State private var confirm = false

    private func matches(_ title: String) -> Bool {
        search.trimmed.isEmpty || title.localizedCaseInsensitiveContains(search.trimmed)
    }

    private var direct: [Chat] {
        store.chats.filter { chat in
            !chat.isThread && chat.archived == archived &&
            (matches(chat.name) || chat.bots.contains(where: matches))
        }.sorted(by: Chat.recent)
    }

    private var available: [Bot] {
        store.bots.filter { bot in
            bot.archived != true && matches(bot.name) && !store.chats.contains {
                !$0.isThread && !$0.archived && $0.includes(store.principal) && $0.bots.contains(bot.name)
            }
        }
    }

    var body: some View {
        NavigationStack {
            List {
                ForEach(direct) { chat in
                    let children = store.children(chat.id)
                    HStack {
                        Button { store.select(chat) } label: {
                            HStack {
                                monogram(chat.name)
                                VStack(alignment: .leading, spacing: 3) {
                                    Text(chat.name).font(.headline).lineLimit(2)
                                    Text(subtitle(chat, count: children.count)).font(.caption).foregroundStyle(.secondary)
                                }
                                Spacer(minLength: 0)
                                Unread(count: chat.unread)
                            }.contentShape(Rectangle())
                        }
                        .accessibilityIdentifier("chat-\(chat.id)")
                        if !children.isEmpty {
                            Button {
                                if !collapsed.insert(chat.id).inserted { collapsed.remove(chat.id) }
                            } label: {
                                Image(systemName: collapsed.contains(chat.id) ? "chevron.right" : "chevron.down")
                                    .font(.caption.bold()).frame(width: 32, height: 44)
                            }.accessibilityLabel("Toggle threads")
                        }
                    }
                    .listRowBackground(store.main == chat.id && store.thread == nil ? Color.own : Color.clear)
                    if !collapsed.contains(chat.id) && search.isEmpty && !children.isEmpty {
                        ForEach(children.prefix(4)) { child in
                            ThreadRow(store: store, chat: child).padding(.leading, 20)
                        }
                        Button("All \(children.count) threads · Filter…") { store.browser = chat }
                            .font(.subheadline).foregroundStyle(Color.accent).padding(.leading, 20).listRowBackground(Color.clear)
                    }
                }
                if archived || !search.isEmpty {
                    Section("Threads") {
                        ForEach(store.chats.filter {
                            $0.isThread && $0.archived == archived && matches($0.name)
                        }.sorted(by: Chat.recent)) { chat in ThreadRow(store: store, chat: chat) }
                    }
                }
                if !archived && !available.isEmpty {
                    Section("Bots") {
                        ForEach(available, id: \.name) { bot in
                            Button { Task { await store.pair(bot) } } label: {
                                HStack {
                                    monogram(bot.name)
                                    Text(bot.name)
                                    Spacer()
                                    Text(bot.state ?? "").font(.caption).foregroundStyle(.secondary)
                                }
                            }.listRowBackground(Color.clear)
                        }
                    }
                }
            }
            .buttonStyle(.plain).listStyle(.plain).scrollContentBackground(.hidden)
            .background(Color.nav)
            .searchable(text: $search, prompt: "Chats, bots and threads")
            .navigationTitle(archived ? "Archived" : "Chats")
            .navigationBarTitleDisplayMode(.inline)
            .refreshable { await store.refresh() }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button { archived.toggle() } label: {
                        Image(systemName: archived ? "bubble.left.and.bubble.right" : "archivebox")
                    }.accessibilityLabel(archived ? "Chats" : "Archived")
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Menu {
                        Text(store.client.base.host ?? "Axe")
                        Button("Disconnect", role: .destructive) { confirm = true }
                    } label: { Image(systemName: "ellipsis") }.accessibilityLabel("Connection")
                }
            }
            .confirmationDialog("Disconnect and clear drafts?", isPresented: $confirm, titleVisibility: .visible) {
                Button("Disconnect", role: .destructive, action: disconnect)
            }
        }
    }

    private func monogram(_ name: String) -> some View {
        Text(name.prefix(2).uppercased()).font(.subheadline.bold()).minimumScaleFactor(0.6)
            .frame(width: 40, height: 40).foregroundStyle(Color.accent)
            .background(Color.accent.opacity(0.11), in: RoundedRectangle(cornerRadius: 12))
    }

    private func subtitle(_ chat: Chat, count: Int) -> String {
        if !chat.includes(store.principal) { return "Read only" }
        let state = chat.status == "working" ? "Thinking…" : chat.status.capitalized
        return count == 0 ? state : "\(state) · \(count) \(count == 1 ? "thread" : "threads")"
    }
}

struct ThreadRow: View {
    let store: Workspace
    let chat: Chat
    var inBrowser = false
    var body: some View {
        Button { store.select(chat) } label: {
            HStack {
                Image(systemName: chat.archived ? "archivebox" : "bubble.left.and.text.bubble.right")
                    .foregroundStyle(.secondary)
                Text(chat.name).lineLimit(2)
                Spacer()
                if chat.status == "working" { ProgressView() }
                Unread(count: chat.unread)
            }.font(.subheadline).frame(minHeight: 32).contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityIdentifier((inBrowser ? "browser-" : "thread-") + String(chat.id))
        .listRowBackground(store.thread?.chatID == chat.id ? Color.own : Color.clear)
        .swipeActions {
            Button(chat.archived ? "Unarchive" : "Archive") {
                Task { await store.change(chat, ["archived": !chat.archived]) }
            }.tint(.accent)
        }
    }
}

struct Unread: View {
    let count: Int
    var body: some View {
        if count > 0 {
            Text("\(count)").font(.caption.bold()).foregroundStyle(Color.canvas)
                .padding(.horizontal, 7).padding(.vertical, 3).background(Color.accent, in: Capsule())
                .accessibilityLabel("\(count) unread")
        }
    }
}

struct ThreadBrowser: View {
    let store: Workspace
    let parent: Chat
    @State private var query = ""
    @State private var archived = false
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        NavigationStack {
            List {
                Toggle("Include archived", isOn: $archived)
                ForEach(store.children(parent.id, archived: archived).filter {
                    query.isEmpty || $0.name.localizedCaseInsensitiveContains(query)
                }) { chat in ThreadRow(store: store, chat: chat, inBrowser: true) }
            }.searchable(text: $query, prompt: "Filter threads")
                .navigationTitle("Threads").navigationBarTitleDisplayMode(.inline)
                .toolbar { Button("Done") { dismiss() } }
        }
    }
}

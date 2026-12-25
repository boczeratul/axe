import SwiftUI

struct Conversations: View {
    @Bindable var store: Workspace
    let disconnect: () -> Void
    @FocusState private var focus: Lane?
    @State private var compactMain = false

    var body: some View {
        VStack(spacing: 0) {
            if !store.status.isEmpty {
                Text(store.status).font(.caption).padding(4).frame(maxWidth: .infinity).background(Color.nav)
            }
            GeometryReader { geo in
                let width = geo.size.width
                let columns = Columns(width: width)
                let fold = division(geo)
                let vertical = fold.flatMap { $0.height > $0.width ? $0 : nil }
                let horizontal = fold.flatMap { $0.height <= $0.width ? $0 : nil }
                let hasThread = store.thread != nil
                let split = columns != .compact && hasThread
                let rail = columns == .expanded || (columns == .split && !hasThread)
                let sidebar = rail ? (vertical?.minX ?? min(315, max(265, width * 0.29))) : 0
                let available = width - sidebar
                let gap = split ? max(1, vertical?.width ?? 1) : 0
                let left = split ? (vertical?.minX ?? (available - gap) / 2) : available
                let showMain = !hasThread || split || compactMain
                let showThread = hasThread && (split || !compactMain)
                ZStack(alignment: .leading) {
                    if rail || store.main == nil {
                        Rail(store: store, disconnect: disconnect).frame(width: rail ? sidebar : width)
                    }
                    if let parent = store.chat(store.main) {
                        pane(.chat(parent.id), parent, false, columns, showMain)
                            .frame(width: max(0, left)).offset(x: sidebar)
                        if let lane = store.thread {
                            pane(lane, parent, true, columns, showThread)
                                .frame(width: max(0, split ? available - left - gap : available))
                                .offset(x: split ? sidebar + left + gap : sidebar)
                        }
                    } else if rail {
                        ContentUnavailableView("Select a chat", systemImage: "bubble.left.and.bubble.right")
                            .frame(width: available).offset(x: sidebar)
                    }
                    if store.drawer && !rail {
                        Color.black.opacity(0.3).onTapGesture { store.drawer = false }
                        Rail(store: store, disconnect: disconnect)
                            .frame(width: min(350, vertical?.minX ?? width * 0.86)).background(Color.nav)
                    }
                }
                .frame(width: width, height: geo.size.height, alignment: .leading)
                .background(Color.own)
                .clipped()
                .onChange(of: columns) { _, new in
                    compactMain = new == .compact && focus != nil && focus?.chatID == store.main
                    if new == .expanded { store.drawer = false }
                }
                .onChange(of: store.thread) {
                    compactMain = false
                    if columns == .compact && store.thread != nil && focus?.chatID == store.main {
                        focus = nil
                    }
                }
                .coordinateSpace(name: "workspace")
                .environment(\.horizontalDivision, horizontal)
                .simultaneousGesture(DragGesture(minimumDistance: 25).onEnded { drag in
                    guard columns == .compact, drag.startLocation.x < 24, drag.translation.width > 65 else { return }
                    if showThread { store.thread = nil }
                    else { store.main = nil; store.thread = nil }
                })
            }
        }
        .foregroundStyle(Color.ink)
        .sheet(item: $store.browser) { parent in ThreadBrowser(store: store, parent: parent) }
        .alert("Axe", isPresented: Binding(get: { store.error != nil }, set: { if !$0 { store.error = nil } })) {
            Button("OK") { store.error = nil }
        } message: { Text(store.error ?? "") }
        .environment(\.openURL, OpenURLAction { url in
            if store.chatLink(url) != nil { store.openLink(url); return .handled }
            return ["https", "http", "mailto"].contains(url.scheme) ? .systemAction : .discarded
        })
    }

    private func pane(_ lane: Lane, _ parent: Chat, _ isThread: Bool, _ columns: Columns, _ visible: Bool) -> some View {
        Conversation(store: store, lane: lane, parent: parent, isThread: isThread,
                     columns: columns, visible: visible && !store.drawer, focus: $focus,
                     reveal: { compactMain = false })
            .id(lane).background(Color.canvas).clipped()
            .opacity(visible ? 1 : 0).allowsHitTesting(visible).accessibilityHidden(!visible)
    }

    private func division(_ geo: GeometryProxy) -> CGRect? {
        if #available(iOS 27.1, *) {
            return geo.reservedRegions(kind: .division).first?.frame
        }
        return nil
    }
}

extension EnvironmentValues {
    @Entry var horizontalDivision: CGRect? = nil
}

struct Conversation: View {
    @Bindable var store: Workspace
    let lane: Lane
    let parent: Chat
    let isThread: Bool
    let columns: Columns
    let visible: Bool
    let focus: FocusState<Lane?>.Binding
    let reveal: () -> Void

    @Environment(\.scenePhase) private var phase
    @Environment(\.horizontalDivision) private var fold
    @State private var rename = false
    @State private var title = ""
    @State private var atEnd = true
    @State private var loading = false

    private var chat: Chat? { store.chat(lane.chatID) }
    private var root: Int? {
        if case .reply(_, let root) = lane { return root }
        return chat?.rootMessageId
    }
    private var history: History { lane.chatID.flatMap { store.histories[$0] } ?? History() }
    private var canWrite: Bool { (chat ?? parent).includes(store.principal) && !(chat ?? parent).archived }
    private var count: Int {
        if let root, let summary = store.message(root, in: parent.id)?.thread { return summary.replyCount }
        return history.messages.count
    }

    var body: some View {
        VStack(spacing: 0) {
            header
            Divider()
            timeline
            if let status = chat?.status, ["working", "queued"].contains(status) {
                HStack {
                    Image(systemName: status == "working" ? "ellipsis.bubble" : "clock")
                    Text(status == "working" ? "Thinking…" : "Queued")
                    Spacer()
                }.font(.caption).foregroundStyle(.secondary).padding(.horizontal, 16).padding(.top, 6)
            }
            if canWrite {
                Composer(store: store, lane: lane, focus: focus)
            } else {
                Text(chat?.archived == true ? "Archived" : "Read only").font(.footnote).padding()
            }
        }
        .task(id: lane) {
            if let id = lane.chatID { await store.load(id) }
            if let root { await store.quote(root, in: parent.id) }
        }
        .task(id: "\(visible)-\(phase)-\(chat?.unread ?? 0)-\(history.messages.last?.id ?? 0)-\(atEnd)") {
            if visible && atEnd && phase == .active, let id = lane.chatID { await store.read(id) }
        }
        .alert("Rename thread", isPresented: $rename) {
            TextField("Thread title", text: $title)
            Button("Cancel", role: .cancel) {}
            Button("Save") {
                if let chat { Task { await store.change(chat, ["title": title.trimmed]) } }
            }.disabled(title.trimmed.isEmpty || title.trimmed.count > 200)
        }
    }

    private var header: some View {
        HStack(spacing: 4) {
            if isThread {
                Button { store.thread = nil } label: {
                    Image(systemName: columns == .compact ? "chevron.left" : "xmark").frame(width: 40, height: 44)
                }.accessibilityLabel("Close thread")
            } else if columns != .expanded {
                Button {
                    if columns == .compact { store.main = nil; store.thread = nil }
                    else { store.drawer.toggle() }
                } label: {
                    Image(systemName: columns == .compact ? "chevron.left" : "sidebar.left").frame(width: 40, height: 44)
                }.accessibilityLabel("Chats")
            }
            VStack(alignment: .leading, spacing: 1) {
                if isThread {
                    Text("Thread · \(parent.name)").font(.caption).foregroundStyle(.secondary).lineLimit(1)
                }
                Text(chat?.name ?? (root == nil ? "New thread" : "Reply in thread"))
                    .font(.headline).lineLimit(1)
            }
            Spacer(minLength: 0)
            if !isThread {
                if columns == .compact && store.thread != nil {
                    Button(action: reveal) { Image(systemName: "arrow.turn.down.right") }.accessibilityLabel("Resume thread")
                }
                Button { store.browser = parent } label: {
                    Image(systemName: "bubble.left.and.bubble.right").frame(width: 40, height: 44)
                }.accessibilityLabel("Threads").accessibilityIdentifier("Threads")
                if canWrite && parent.kind == "direct" {
                    Button { store.thread = .start(parent: parent.id); reveal() } label: {
                        Image(systemName: "square.and.pencil").frame(width: 40, height: 44)
                    }.accessibilityLabel("New thread")
                }
            } else if let chat {
                Menu {
                    if let root { Button("Show in chat") { showRoot(root) } }
                    if chat.includes(store.principal) {
                        Button("Rename") { title = chat.name; rename = true }
                        Button(chat.archived ? "Unarchive" : "Archive") {
                            Task { await store.change(chat, ["archived": !chat.archived]) }
                        }
                    }
                } label: { Image(systemName: "ellipsis.circle").frame(width: 44, height: 44) }
                .accessibilityLabel("Thread actions").accessibilityIdentifier("Thread actions")
            }
        }
        .padding(.horizontal, 8).padding(.vertical, 5).buttonStyle(.plain)
    }

    private func showRoot(_ root: Int) {
        if columns == .compact { store.thread = nil }
        Task { await store.locate(root, in: parent.id) }
    }

    private var timeline: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(spacing: 12) {
                    if let root, let original = store.message(root, in: parent.id) {
                        MessageView(store: store, message: original, lane: lane, root: true, writable: false)
                        Button("Show in chat") { showRoot(root) }.font(.caption)
                        HStack {
                            Text("\(count) \(count == 1 ? "reply" : "replies")").font(.caption.bold()).foregroundStyle(.secondary)
                            Divider().frame(maxWidth: .infinity, maxHeight: 1).background(Color.own)
                        }
                    }
                    if history.loaded && history.hasMore, let id = lane.chatID {
                        Button(loading ? "Loading…" : "Earlier messages") {
                            Task { loading = true; await store.load(id, older: true); loading = false }
                        }.disabled(loading)
                    }
                    ForEach(history.messages) { message in
                        MessageView(store: store, message: message, lane: lane, root: false, writable: canWrite)
                            .id(message.id)
                    }
                    if history.loaded && history.messages.isEmpty && root == nil {
                        Text("No messages yet").foregroundStyle(.secondary)
                    }
                    Color.clear.frame(height: 8).id("end")
                }
                .scrollTargetLayout().padding(.horizontal, 12).padding(.top, 12)
            }
            .defaultScrollAnchor(.bottom, for: .initialOffset)
            .defaultScrollAnchor(.top, for: .alignment)
            .scrollPosition(id: $store.anchors[lane], anchor: .bottom)
            .scrollDismissesKeyboard(.interactively)
            .onScrollGeometryChange(for: Bool.self) { value in
                value.contentSize.height - value.visibleRect.maxY < 48
            } action: { _, end in atEnd = end }
            .onChange(of: history.messages.last?.id) { old, _ in
                if (old == nil && store.anchors[lane] == nil) || atEnd || history.messages.last?.sender == store.principal {
                    proxy.scrollTo("end", anchor: .bottom)
                }
            }
            .onChange(of: store.jump) { _, target in
                if let target, history.messages.contains(where: { $0.id == target }) {
                    proxy.scrollTo(target, anchor: .center)
                    store.jump = nil
                }
            }
            .overlay(alignment: .bottomTrailing) {
                if !atEnd {
                    Button { proxy.scrollTo("end", anchor: .bottom) } label: {
                        Image(systemName: "arrow.down").padding(12).background(.regularMaterial, in: Circle())
                    }.padding(8).accessibilityLabel("Latest messages")
                }
            }
            .mask {
                GeometryReader { geometry in
                    let top = geometry.frame(in: .named("workspace")).minY
                    Rectangle().overlay {
                        if let fold {
                            Rectangle().frame(height: fold.height).position(x: geometry.size.width / 2, y: fold.midY - top)
                                .blendMode(.destinationOut)
                        }
                    }.compositingGroup()
                }
            }
        }
    }
}

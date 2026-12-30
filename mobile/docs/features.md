# Axe for iPhone and iPad

Start with the [build and connection guide](../README.md).

## Connect and chat

Enter the server URL and API key, or run `axe token pair` on a trusted machine and open or paste the one-time link. Check the displayed host before tapping Connect. Both Desktop pairing schemes are registered. Use HTTPS outside a trusted local network. A simulator can reach a server on the Mac at `127.0.0.1`. On a phone, use an address reachable from the phone.

The app saves the connection and drafts in the iOS Keychain. To clear them, tap the ellipsis in Chats and choose Disconnect. Disconnect before pairing a different server.

- **Chats** puts unread conversations first, including unread threads. Bots you can start a chat with follow the existing conversations. **Read-only** lists bot pairs by latest activity and disappears when empty.
- Tap the magnifying glass to search chats, bots and threads. Expand a chat to see its four most recent or unread threads, or open the full thread list. Use the archive button for archived conversations.
- Long-press a message to copy it, quote it, or reply in a thread. Your first reply creates the thread. To start a separate thread, open **Threads** and tap **+**.
- Tap a reply count or open the thread browser to switch threads. The thread menu offers rename, archive and unarchive. Tap the root message to find it in chat, or hold it and choose **Show in chat**. The app also understands links such as `axe://thread/42` and same-server `/chats/1?thread=42`.
- Use **+** to attach a photo or file. Tap the file icon or name to preview or share an attachment. Markdown opens formatted. Other text and code can be selected and copied. A failed send keeps the draft and reuses its idempotency key on retry.

Tap **Threads** to toggle the right sidebar. Choose a thread, then tap its back arrow to return to the same list and filter. On iPhone Duo, when iOS puts the status items on the right, **Threads** and **Canvas** sit below them. A dot on **Threads** means there are unread replies. Tap either selected button to close its pane. In other layouts, use the × to close the sidebar. Opening the list replaces Canvas on screen and keeps its tabs.

Below 640 safe points, the list and thread use the whole page. Swipe from the left edge to return to the chat. At 640 points the chat and sidebar share the screen. At 1,000 points Chats also stays visible on the left. Drag the divider and both panes reflow as you move, whether the sidebar shows the list or a thread. The handle appears only while dragging. Release to save the new split, or double-tap to restore equal widths. VoiceOver users can adjust **Threads sidebar width** by swiping up or down. Each pane keeps at least 320 safe points on a flat display. The app remembers the proportion on this device. A reserved fold takes precedence.

### 待辦事項

Tap **待辦事項** above Chats. Waiting questions appear oldest first. The badge shows up to 99, then **99+**, and VoiceOver reads the full count. Pull to refresh. A warning names unavailable sources and offers Retry. Counts can be partial while a warning or spinner is visible.

Tap a row to read and answer it in the same column. Back restores the list position. The detail page shows the full question, board context, attachments and reference cards. Use a message’s option buttons or type a reply, including after choosing an option. The chat composer supports voice and files. Each item keeps its own draft. A failed send keeps the draft and offers Retry.

- **Go to original message** opens the highlighted message, loading earlier history as needed. Back returns to the item. **Open conversation** opens the destination when there is no verified message.
- The line above the composer identifies the destination. A verified Axe message receives a threaded or direct chat reply with its message ID. Otherwise the app quotes the item in the linked conversation or the bot’s direct chat. Escalations use the task owner and the latest escalation question, with the title as fallback. Replying leaves task state unchanged.
- A Telegram reference such as `card:9` can appear in the link or the line. The app checks nearby IDs together in the background and verifies the outgoing card. If history is unavailable the item stays visible. Options appear as text and the reply box still sends through Axe.
- **Ask in Telegram** appears when the bot’s Telegram channel has a username. It opens that chat with a Traditional Chinese draft quoting the board line, item number and local Telegram card number. It asks the bot to reply to the original so you can tap the quote to jump there. Axe copies the draft to the device-only clipboard in case Telegram leaves the field empty. Without Telegram, iOS opens the t.me link in a browser. Review and send it yourself. Opening the link leaves the item and count unchanged.
- Only waiting questions appear in the list and count. Sending successfully keeps the answer visible in detail. An owner button press or direct reply in chat or Desktop also counts, even for a linked question outside recent history. An unrelated message does not. Answered or closed Telegram cards leave the list too.
- Several lines can share one original, including links with `&q=2`. Answer each separately from its detail page. A response elsewhere cannot identify a particular line, so those lines stay until the bot ticks them.
- This device keeps answers and drafts in secure storage. Correcting a link keeps the answer. Changed wording or a question sent after the answer can bring the item back. You can keep typing if someone answers or removes the item while it is open.

The shared hub subscribes to chat, task, ask and reference updates. Its mobile extension reads up to four active bots’ boards at once. The list includes open Decide items and escalated tasks. Server 0.17.1 has no combined open-button feed. For standalone chat questions the app checks the latest 50 messages in each of the 24 most recently active writable, unarchived chats and threads. Older standalone cards or replies outside that window can be missed. Explicit chat and message links on board lines can reach beyond this window. A shared task or document alone does not identify an original message.

## Canvas and the Control Plane

Tap the grid in Chats to open the Canvas picker. Search for an overview, a store widget, Control Plane, a document or a task. Each choice opens a tab. Tap **+** in Canvas for the same picker, or swipe across the tab names to find another tab. From a chat or thread, **Canvas** returns to the saved tabs and opens the picker if there are none.

Choose **Control Plane** from the picker or the Chats menu. The app opens the portal signed in to the connected server. Links to routines, goals, services and settings use the same session. Use **Page actions** to sign out of the portal without disconnecting chat. The app remembers that choice until you tap **Sign in**. If the session expires, the app tries to renew it once before asking you to sign in.

The Control Plane opens stored files in the native preview, including when a page directs you to a file automatically. An embedded frame cannot open a stored file as a page. Small HTML files appear as source text. Tap **Export** on a document to choose a location in Files.

A chat or thread shows one or two references as cards below the message, even when the body is collapsed. Larger groups wrap as chips. With six or more, tap **+N more** to expand the group. References named in prose appear inline. Code and link labels stay literal. A missing reference shows its status and cannot be opened.

Tap a task card, inline reference or task link on the connected portal to see the task’s state, owner, latest activity and specification. **Events** shows the full history. **Open in pane** and **New tab** open the task in Canvas. Cards use the shared reference model and the hub’s batched lookups. Socket changes refresh subscribed references across panes.

Tap a link or attachment for a preview sheet. Swipe down to dismiss it. **Open in pane** keeps what you were reading beside the current pane. If both places are taken, it replaces the selected pane. **New tab** keeps the current tab intact. Long-press a link for the same choices. Chat and bot references take you to the conversation.

- On a phone, use the back arrow or swipe from the left edge to return to chat. Tap **Canvas** to go back to your tabs. On wider screens Canvas opens beside the thread you are writing in, or beside the chat if no thread is open. The back arrow hides Canvas and brings back the conversation layout.
- When Canvas itself has at least 644 points, drag the divider to resize two panes. In a smaller window, tap the pane names to switch between them. Both return when the window widens.
- Documents have a contents list for Markdown, version history, comments and file information. Tasks include the spec, artifacts, events and runs. Select a run to filter the trace, expand tool calls or load older history.
- Pinch to zoom an image. Use Share or the system preview for other files. The inline text limit is 512 KiB. Document previews stop at 256 Ki characters or 512 KiB. Files over 32 MiB have no local preview.
- Web and tunnel links open in an isolated browser. Swipe from the page edges to go back or forward. In the preview or Canvas bar, **Page actions** offers available history directions, **Reload**, **Open in Safari** and **Share** for the focused page. Safari has its own sign-in. Sealed form links open in Safari because the portal view has no Desktop sealing bridge and its private scheme cannot guarantee a secure WebCrypto context.

The app saves tabs, pane selections and split sizes in Keychain for the current connection. Disconnect clears them, the drafts, the cached files and the credential. Hidden panes release their subscriptions and web views. Returning to a pane reloads its data. Web pages also reload after memory pressure. Page history and unsent web form input can be lost.

### Read-only overviews

Each overview follows server changes through the shared data hub. Its filters are saved with the pane. Tap a task to preview it or hold it for pane and tab options. Make changes in chat or the Control Plane.

- **Tasks** shows counts, owner, label, search and sort controls and up to 200 matches. **Runs** combines the latest 100 task runs and 100 bot runs. Tap a task run to see its trace.
- **Cost & Usage** shows estimated spend by model, runtime or bot. Tap a daily bar for the amount. **Attention** shows escalations and unrated cards. Both have 24-hour, 7-day and 30-day ranges.
- **Services** opens the last 100 log lines under the service you tap. **Fleet** shows node load, runtime health and quotas. Fleet and Pulse list Claude model limits below the account quota when the server reports them. A model marked **out until** can be unavailable while other models on the same login remain ready.
- **Goals** expands to show intent and budget. Switch to **Routines** for schedules and links to the latest tasks.
- **Pulse** puts each live run on a line from its bot to its node. Tap a task line to open it. Filter by bot or scroll down for nodes, runtimes, 14 days of activity, tasks, services and routines. Reduce Motion keeps the dots still. The animation stops when you scroll past it or leave the view. While reconnecting, Pulse labels the last known work and pauses the dots.

### Store widgets

Tap a store widget in the picker or a `widget:` reference in chat to run it. Tap **Update available** to load a changed version or bundle. If the manifest disappears, the pane shows a removal notice and drops out of the saved layout. **Retry** creates a fresh web view.

The app downloads the immutable bundle through its own authenticated connection and checks the 2 MiB limit and SHA-256. Each widget has a separate, ephemeral WKWebView. The app installs network blocking rules before loading the private page, applies Desktop’s content security policy, denies further navigation and disables workers, WebRTC and WebTransport. The bridge grants only requested read views on Desktop’s allowlist. It accepts internal Canvas references and rejects browser destinations. It never hands the page the app’s connection or credentials.

## Voice input

Tap the microphone in a chat or thread. The red dot, level meter and timer show that recording has started. Tap the checkmark to transcribe or **×** to cancel. You can also cancel during transcription. Speech is appended to your draft. Review or edit the text and tap Send yourself. The app drops clips shorter than one second and silent recordings, and stops automatically just before five minutes.

Tap the chevron next to the microphone to select English, Mandarin, Cantonese, Japanese or Korean. The choice is remembered on the device. The first choice follows the device language when supported, otherwise English. There is no automatic language detection. Mandarin uses the Taiwan model for Traditional Chinese or a Taiwan region. The app also converts Chinese text to the preferred script. Mixed speech can lose words. In a generated Mandarin sample containing “check the calendar” and “meeting”, Apple’s Taiwan dictation model on a Mac kept “Calendar” and “meeting” but missed “check the”.

Audio stays in a temporary file on the device. The app deletes it after transcription, cancellation or failure. Switching conversations, opening a thread, backgrounding and audio interruptions cancel voice input. Folding or rotating keeps the draft. Voice input stops if a sheet or the compact Canvas layout hides the recording controls. If permission is denied, use **Open Settings**.

On iOS 26 and later, Apple’s SpeechAnalyzer uses SpeechTranscriber or an on-device DictationTranscriber when its model is already installed or the newer transcriber is unavailable. If a download is needed, choose **Download & use** and wait for it to finish, then close options and tap the microphone. You can cancel a download. **Release model** drops Axe’s reservation when it has one. iOS manages shared files and decides when to delete them. Earlier iOS versions require speech permission and a recognizer with on-device support. Axe enforces local recognition and never retries over the network. iOS chooses the microphone. Desktop’s model picker, input device picker and keyboard shortcut are unavailable here.

## Test

From the repository root, run the mobile checks.

```sh
npm run typecheck -w mobile
npm run lint -w mobile
npm test -w mobile
xcrun swiftc mobile/modules/axe-layout/ios/Origin.swift mobile/native-tests/main.swift -o "$TMPDIR/axe-origin-tests"
"$TMPDIR/axe-origin-tests"
```

For the Release UI test, also install the repository's Rust toolchain, Python 3, XcodeGen and GNU coreutils (`brew install xcodegen coreutils`). Use the default simulator settings with the software keyboard enabled.

```sh
./mobile/test-simulator.sh
./mobile/test-simulator.sh iPhone-17 iOS-27-3
./mobile/test-simulator.sh --column
for device in iPhone-Duo iPad-Pro-13-inch-M5-12GB iPhone-17; do
  ./mobile/test-simulator.sh --files "$device"
  ./mobile/test-simulator.sh --margins "$device"
  AXE_IOS_CONTENT_SIZE=accessibility-large ./mobile/test-simulator.sh --margins "$device"
done
./mobile/test-simulator.sh --refresh
./mobile/test-simulator.sh --refresh iPad-Pro-13-inch-M5-12GB
./mobile/test-simulator.sh --keyboard
./mobile/test-simulator.sh --composer
./mobile/test-simulator.sh --composer iPhone-17
./mobile/test-simulator.sh --card
./mobile/test-simulator.sh --canvas iPhone-17
./mobile/test-simulator.sh --overviews iPhone-17
./mobile/test-simulator.sh --overviews iPhone-Duo
```

The default is an iPhone Duo on iOS 27.3. The script builds Axe with `scripts/cargo_shared.sh`, starts an isolated, unauthenticated server on a free loopback port and creates a disposable simulator. It checks connection, Keychain restore, code block spacing in chat and thread bubbles, live messages, replies and server-side archive state. On Duo it checks the waiting count, a jump to a thread and live removal after an answer. It also checks live updates in both panes and drafts through folding and rotation. The script shuts down the server and deletes its temporary data and simulator on exit. Set `AXE_IOS_DERIVED` to choose the Xcode build cache.

With `--canvas`, the script also builds the portal, enables server authentication and generates a disposable API key. The tests check that a failed board cannot look empty, open chat links, switch tabs, relaunch, check sign-out and visit the main portal pages. A loopback fixture expires one session and checks that an outside page receives no key or cookie. It supplies sample log lines in place of a running node. The file checks exercise link and script navigation, a blocked blob frame, a separate HTML frame with a sandbox policy, a document export and an MP4 seek. The test also requests a specific byte range and checks the returned bytes and headers inside WebKit. The script checks the temporary database for unrevoked sessions before cleanup.

With `--overviews`, an authenticated loopback fixture supplies made-up operational data and sends change events to the app. The tests check each live overview, Pulse task navigation, a service log, search and a thread draft alongside Canvas. They open both ordinary and hostile widget references, check updates and removal and verify both bundles load without a request to the fixture’s network or navigation targets. On wide devices they exercise microphone denial and rotation, and on Duo they also fold to the cover. Screenshots are attachments in the Xcode test result. Set `AXE_IOS_DERIVED` to a directory outside the temporary fixture to keep them.

### Widget checks

From `mobile/native-tests/network`, run `python3 run.py` on an Apple silicon Mac with the iOS 27.3 runtime. The probe uses separate TCP and UDP ports and observes only its own synthetic names on multicast DNS. It runs a control, the app policy plus Desktop CSP, and the app policy alone. A failed control or observed leak fails the run. Ordinary link prefetch can be a no-op even in the control.

For the store fixture, set `AXE_WIDGET_FIXTURES` to a private directory containing matching `svcmap.json`, `svcmap.js`, `axe-pulse.json` and `axe-pulse.js` files. Set `AXE_WIDGET_MAP_DOC` to the document path the service map reads. Run `AXE_IOS_SERVER_BIN="$(command -v axe)" ./mobile/test-simulator.sh --widgets` with the desired server binary installed. This copies the binary into an isolated fixture and loads the supplied bundles against made-up data.

### Voice checks

Run `AXE_IOS_VOICE_TESTS=1 ./mobile/test-simulator.sh` for the conversation test plus microphone denial and language selection in Release. A separate temporary copy uses `uitest/voice-entry.tsx` to drive the real controls with simulated levels and text, including cancel, Done and switching to a thread. The same bundle captures the Telegram URL at openURL after the simulator checks for Telegram. The regular app does not import this entry.

On Apple silicon with macOS 26 or later, run `./mobile/test-speech.sh` for a standalone Swift check, or pass a booted iOS 26+ simulator UDID. It generates English, Taiwan Mandarin and mixed clips with `say` and runs the same Swift transcriber as the app. It reports missing models and never downloads one. The iOS 27.3 simulator tested here had no usable models. It eventually listed English as installed but reported no compatible audio formats, and the analyzer rejected the file. The same files worked on macOS.

On a real phone, grant and deny microphone access and, on older iOS, speech recognition. Download, cancel, retry and release a model. With networking off, check each language, Traditional characters and mixed speech. Try a short clip, silence and background noise. While recording, take a call, disconnect AirPods, switch apps, open another chat or thread and change orientation. Check that the microphone indicator goes out on cancellation, temporary recordings disappear and only the intended draft changes.

## Design tokens

Run `node mobile/tokens.mjs` from the repository root when Quiet or Desktop CSS changes. It resolves the default dark and light palettes and emits `mobile/src/tokens.ts` for Metro. Mobile lint checks that the generated file matches its inputs. Desktop defines the palettes, selection effects and shape tokens. Edit the phone scale in `mobile/tokens.mjs` for type, icons, spacing and touch targets. Regenerate the file and run the mobile tests to check type sizes and contrast.

## Shared code and limits

- `@axe-os/data-hub` owns subscriptions, paging, message and chat state, read cursors and actions. `@axe-os/api-types` supplies types and decoders. The app imports Desktop's shared frame parser, server and pairing validation, voice languages and time limits, and icon. Metro resolves the mobile copy of React for the native renderer.
- The HTTP and WebSocket transport, Keychain storage, navigation, Markdown rendering and touch controls live here. There is no Electron IPC or desktop DOM. iOS handles WebSocket control frames internally. The app pings every 15 seconds and resumes from the last delivered message after 45 seconds without a visible frame, even on a quiet connection.
- Add routes in `src/canvas/links.ts` and panes in `src/canvas/registry.tsx`. The app imports the Desktop reference parser, browser URL checks, split calculations and the shared document and run transcript helpers. The overview screens import Desktop’s pure models, Pulse data and statistics, and node runtime subscriptions. Mobile has two panes per tab, read-only viewers and plain monospaced code.
- Swift handles API key entry, pairing and Keychain migration. The portal uses a private WebKit scheme. Native code sends the bearer key to `POST /api/session` and keeps the returned HttpOnly cookie outside WebKit. It checks scheme, host and effective port on every authenticated request and refuses redirects. Only the matching private origin is translated back to the server origin. Requests with an opaque or foreign origin keep that value and receive no session. WebKit receives the server’s content security policy, disposition, length and byte-range headers. It never receives the server’s Set-Cookie header. Sign-out, replacement and disconnect attempt `POST /api/session-end` before dropping the session. If the server is unreachable, local data is cleared but server revocation cannot be confirmed.
- Ordinary browser panes have nonpersistent WebKit storage and no app bridge. HTTP is allowed for web content. This setting does not relax App Transport Security for native API requests. Prefer HTTPS.
- There is no embedded node or Android build. The server has no APNs support, so the app cannot notify you while closed.

### Chats sidebar

At 1,000 safe points and wider, drag the right edge of Chats or 待辦事項. The handle appears under a pointer or while dragging. Double-tap to restore the default, or adjust **Chats sidebar width** with VoiceOver. The device remembers the width in points. Narrower windows temporarily limit it to keep room for the chat, Threads and Canvas. Run `./mobile/test-simulator.sh --rail` for the 13-inch iPad checks.

### Hardware keyboard and Telegram cards

Command+Return sends from the focused chat, thread or to-do reply. Return inserts a newline. Finish composing marked text before sending. The iPad `--keyboard` test uses SimulatorKit to send hardware key events from the Mac and checks the resulting messages in the isolated database. It also captures a dark landscape Telegram card. Use `--card` for the folded light appearance. Telegram code blocks have the same Copy action as chat code blocks. Tap a hidden spoiler to reveal it.

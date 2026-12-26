# Build Axe for iPhone and iPad

Build a Release app on your Mac, then pair it with an Axe server. The app includes its JavaScript, so you can close Terminal after the build. You don't need Metro or an Expo account.

## Quick start

1. Install [Xcode](https://developer.apple.com/xcode/) from the Mac App Store. Open it once, accept the license and finish setup. In **Xcode → Settings → Components**, install iOS support and an iOS Simulator runtime.
2. Install [Node.js 24](https://nodejs.org/en/download) with npm and CocoaPods (`brew install cocoapods` with [Homebrew](https://brew.sh/)). In Terminal, check `node -v`, `npm -v` and `pod --version`.
3. Allow about 50 GiB free after installing Xcode and the runtime. On an Apple silicon Mac, a clean simulator build took about 10 minutes including downloads (9 min 44 s with fresh npm, CocoaPods and Xcode build directories). The checkout, dependencies, caches and build products used 4.8 GiB afterward. Xcode temporarily allocated another 37 GiB during compilation. Download times vary.

Tested with macOS 27.2.1, Xcode 27.3, iOS Simulator 27.3, Node 24.16.0, npm 11.13.0 and CocoaPods 1.17.0.

### Run in Simulator

Run these commands in Terminal. Keep this window in the repository root for the steps below.

```sh
git clone -b ios-app https://github.com/boczeratul/axe.git
cd axe
./mobile/build-ios.sh simulator
```

The script installs dependencies, generates the Xcode project in `mobile/ios` and launches Axe. It uses a running iPhone simulator if available, otherwise an iPhone on the newest installed runtime. To choose a specific iPhone, set `SIMULATOR_UDID` to its identifier from `xcrun simctl list devices available`. Look for **Connect to Axe**. In Xcode 27, select the running iPhone in Device Hub if its screen isn't visible.

### Run on your iPhone

1. In **Xcode → Settings → Apple Accounts**, sign in with your Apple Account (Apple ID). [Apple's setup guide](https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices) covers pairing and automatic signing.
2. Connect and unlock the iPhone. Trust your Mac when prompted and pair the phone in Xcode. On the phone, enable [Developer Mode](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device) under **Settings → Privacy & Security**, restart and confirm.
3. Find your ten-character [Team ID](https://developer.apple.com/help/glossary/team-id) under **Membership details** in your developer account. For a Personal Team, create an **Apple Development** certificate under **Manage Certificates** in Xcode if needed. If you have one such certificate, this prints its team ID.

```sh
security find-certificate -c "Apple Development" -p | openssl x509 -noout -subject -nameopt multiline | awk '/organizationalUnitName/{print $NF}'
```

Replace both placeholders below. Choose a unique bundle ID such as `com.yourdomain.axe`. Keep it for updates. The simulator uses `io.axe-os.mobile`, which belongs to upstream.

```sh
TEAM_ID='YOUR_TEAM_ID' BUNDLE_ID='YOUR_BUNDLE_ID' ./mobile/build-ios.sh device
```

This lets Xcode register the device and app ID, sign the app, install it and launch it. If iOS reports an untrusted developer, open **Settings → General → VPN & Device Management**, select your own developer entry, follow the trust prompts and reopen Axe.

A free [Personal Team](https://developer.apple.com/help/account/basics/about-your-developer-account/) allows up to three devices, three apps per device and ten app IDs. Profiles expire after seven days. Rerun the device command to sign and install again. We verified signing with an existing development profile by adding `--build-only`, which skips registration, installation and launch.

## Connect to Axe

We tested pairing with Axe server 0.17.1 and ran the simulator tests against 0.17.3. If you need a server, see the [Axe quickstart](../docs/user/getting-started/quickstart.md).

1. Use an address the device can reach. Simulator can reach a server on this Mac at `http://127.0.0.1:8790`. On a phone, loopback means the phone itself. Use your server's authenticated HTTPS address and allow local network access if prompted.
2. On a trusted computer with the owner's CLI configured for that server, run `axe token pair`. Keep the link private. It works once for ten minutes.
3. Tap **Use a pairing link**, paste the entire link, check the displayed host and tap **Connect**. You should see **Chats**. You can also enter the server URL and an API key on the first screen. To switch servers, open the ellipsis menu in Chats and tap **Disconnect**.

## Update or troubleshoot

Run `git pull --ff-only` from the repository root and repeat your build command. The script refreshes npm dependencies and the generated project. Keep native changes outside `mobile/ios`.

- **Wrong Xcode or missing runtime** — Open Xcode and finish installing iOS components. For a custom installation, set `DEVELOPER_DIR` to the app's `Contents/Developer` directory.
- **No matching iPhone** — Create an iPhone simulator in Xcode. For a physical device, unlock it and check pairing and Developer Mode. With several phones, set `DEVICE_UDID` to the identifier shown in Xcode.
- **Signing failed** — Check your team and certificate, pick an unused bundle ID and let Xcode manage signing. Don't use the simulator ID.
- **Invalid link or connection failed** — Check that the server address opens on the device. If the link points to the wrong host, use the reachable URL and an API key. For an expired or used link, run `axe token pair` again.

See the [feature and test guide](docs/features.md) for chat, Canvas, voice input, shared code and simulator tests.

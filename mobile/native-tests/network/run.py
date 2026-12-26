"""Run from this directory on an Apple silicon Mac. Synthetic loopback and .local names only."""
import json, os, pathlib, plistlib, re, selectors, socket, subprocess, tempfile, time

Path = pathlib.Path
check = subprocess.check_output
def sim(*args):
    return check(['xcrun', 'simctl', *args], text=True).strip()

routes = 'fetch xhr socket events beacon img css importCSS font script module iframe form prefetch preconnect dns-prefetch popup media worker stun transport location https wss frameRTC'.split()
selector = selectors.DefaultSelector()
urls = {}
for route in routes:
    for kind in [socket.SOCK_STREAM, socket.SOCK_DGRAM]:
        s = socket.socket(type=kind)
        s.bind(('127.0.0.1', 0 if kind == socket.SOCK_STREAM else port))
        port = s.getsockname()[1]
        if kind == socket.SOCK_STREAM:
            s.listen()
        selector.register(s, selectors.EVENT_READ, route)
    urls[route] = f'http://127.0.0.1:{port}/'

mdns = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
mdns.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEPORT, 1)
mdns.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
mdns.bind(('', 5353))
mdns.setsockopt(socket.IPPROTO_IP, socket.IP_ADD_MEMBERSHIP,
                socket.inet_aton('224.0.0.251') + socket.inet_aton('0.0.0.0'))
selector.register(mdns, selectors.EVENT_READ, 'mdns')

with tempfile.TemporaryDirectory() as tmp:
    app = Path(tmp) / 'Probe.app'
    app.mkdir()
    bundle = 'test.local.widgetprobe'
    (app/'Info.plist').write_bytes(plistlib.dumps(dict(CFBundleIdentifier=bundle, CFBundleExecutable='Probe',
        CFBundleVersion='1', CFBundlePackageType='APPL', UILaunchScreen={}, UIApplicationSceneManifest=dict(UIApplicationSupportsMultipleScenes=False),
        NSAppTransportSecurity=dict(NSAllowsArbitraryLoadsInWebContent=True, NSAllowsLocalNetworking=True))))
    policy = Path('../../../desktop/src/shared/widget-sandbox.ts').read_text()
    (app/'policy.txt').write_text(re.search(r'WIDGET_SANDBOX_CSP =\s*"([^"]+)"',policy)[1])
    (app/'probe.js').write_text(Path('probe.js').read_text().replace('URLS',json.dumps(urls)).replace('PID',str(os.getpid())))
    check(['xcrun','--sdk','iphonesimulator','swiftc','-parse-as-library','-target','arm64-apple-ios26.0-simulator','Probe.swift','../../modules/axe-layout/ios/WidgetPolicy.swift','-o',app/'Probe'])
    check(['codesign','-s','-',app])
    device = sim('create',f'widget-probe-{os.getpid()}','com.apple.CoreSimulator.SimDeviceType.iPhone-17','com.apple.CoreSimulator.SimRuntime.iOS-27-3')
    try:
        sim('boot',device)
        sim('bootstatus',device,'-b')
        sim('install',device,app)
        leaks = {}
        for mode in ['control','full','native']:
            log = Path(sim('get_app_container',device,bundle,'data'))/'tmp'/mode
            sim('launch','--stdout='+str(log),device,bundle,mode)
            seen = set()
            end = time.monotonic()+12
            while time.monotonic()<end:
                for key,_ in selector.select(.2):
                    s = key.fileobj
                    if s is mdns:
                        packet = s.recv(65535).lower()
                        for route in ['dns-prefetch', 'dns-fetch', 'dns-preconnect', 'dns-anchor', 'dns-frame', 'dns-hint']:
                            if f'{route}-{os.getpid()}-{mode}'.encode() in packet:
                                seen.add(route+' mDNS')
                    elif s.type == socket.SOCK_STREAM:
                        conn,_ = s.accept()
                        conn.close()
                        seen.add(key.data+' TCP')
                    else:
                        packet,_ = s.recvfrom(65535)
                        seen.add(key.data+(' STUN' if packet[4:8]==bytes.fromhex('2112a442') else ' UDP'))
            sim('terminate',device,bundle)
            print(mode,log.read_text(),sorted(seen),flush=True)
            assert "probe {" in log.read_text(), "probe did not execute"
            if mode == 'control':
                required = {r+' TCP' for r in routes if r not in ('transport','stun','frameRTC','prefetch','dns-prefetch')}
                required.update(['stun STUN','frameRTC STUN','transport UDP','dns-fetch mDNS','dns-prefetch mDNS'])
                assert not required - seen, ('missing controls', required - seen)
            elif seen:
                leaks[mode] = sorted(seen)
        assert not leaks, leaks
    finally:
        sim('shutdown',device)
        sim('delete',device)

import Cocoa
import WebKit
import UniformTypeIdentifiers

// MARK: - Custom URL Scheme Handler (serves bundled dist/ without opening a network port)

final class LunaSchemeHandler: NSObject, WKURLSchemeHandler {
    private let webRootURL: URL

    init(webRootURL: URL) {
        self.webRootURL = webRootURL.standardizedFileURL
        super.init()
    }

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url else {
            urlSchemeTask.didFailWithError(NSError(domain: "LunaScheme", code: 400))
            return
        }

        var relativePath = url.path
        if relativePath.isEmpty || relativePath == "/" {
            relativePath = "/index.html"
        }
        if relativePath.hasPrefix("/") {
            relativePath.removeFirst()
        }

        let fileURL = webRootURL.appendingPathComponent(relativePath).standardizedFileURL

        // Prevent path traversal outside webRootURL
        guard fileURL.path.hasPrefix(webRootURL.path),
              FileManager.default.fileExists(atPath: fileURL.path),
              let data = try? Data(contentsOf: fileURL) else {
            let notFound = HTTPURLResponse(
                url: url,
                statusCode: 404,
                httpVersion: "HTTP/1.1",
                headerFields: ["Content-Type": "text/plain"]
            )!
            urlSchemeTask.didReceive(notFound)
            urlSchemeTask.didReceive(Data("Not Found".utf8))
            urlSchemeTask.didFinish()
            return
        }

        let mimeType = Self.mimeType(for: fileURL)
        let headers: [String: String] = [
            "Content-Type": mimeType,
            "Content-Length": "\(data.count)",
            "Access-Control-Allow-Origin": "*",
            "Cache-Control": "no-cache"
        ]

        let response = HTTPURLResponse(
            url: url,
            statusCode: 200,
            httpVersion: "HTTP/1.1",
            headerFields: headers
        )!

        urlSchemeTask.didReceive(response)
        urlSchemeTask.didReceive(data)
        urlSchemeTask.didFinish()
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {
        // Nothing async to cancel
    }

    private static func mimeType(for url: URL) -> String {
        switch url.pathExtension.lowercased() {
        case "html", "htm": return "text/html; charset=utf-8"
        case "js", "mjs":   return "application/javascript; charset=utf-8"
        case "css":         return "text/css; charset=utf-8"
        case "json":        return "application/json; charset=utf-8"
        case "svg":         return "image/svg+xml"
        case "png":         return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "webp":        return "image/webp"
        case "woff2":       return "font/woff2"
        case "woff":        return "font/woff"
        case "ttf":         return "font/ttf"
        default:
            if let utType = UTType(filenameExtension: url.pathExtension),
               let mime = utType.preferredMIMEType {
                return mime
            }
            return "application/octet-stream"
        }
    }
}

// MARK: - Borderless Desktop-Level Wallpaper Window

final class WallpaperWindow: NSWindow {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }

    let webView: WKWebView

    init(screen: NSScreen, webRootURL: URL) {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(LunaSchemeHandler(webRootURL: webRootURL), forURLScheme: "luna")
        config.preferences.setValue(true, forKey: "allowFileAccessFromFileURLs")

        let frame = screen.frame
        self.webView = WKWebView(frame: NSRect(origin: .zero, size: frame.size), configuration: config)
        self.webView.autoresizingMask = [.width, .height]
        self.webView.setValue(false, forKey: "drawsBackground")

        super.init(
            contentRect: frame,
            styleMask: [.borderless],
            backing: .buffered,
            defer: false
        )

        // Sit right above the system static wallpaper and strictly below desktop icons & all windows
        let desktopLevel = Int(CGWindowLevelForKey(.desktopWindow)) + 1
        self.level = NSWindow.Level(rawValue: desktopLevel)
        self.collectionBehavior = [
            .canJoinAllSpaces,
            .stationary,
            .ignoresCycle,
            .fullScreenNone
        ]
        self.backgroundColor = .black
        self.isOpaque = true
        self.hasShadow = false
        self.ignoresMouseEvents = true
        self.isReleasedWhenClosed = false
        self.contentView = self.webView

        if let entryURL = URL(string: "luna://app/index.html") {
            self.webView.load(URLRequest(url: entryURL))
        }
    }
}

// MARK: - App Delegate & Menu Bar Controller

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate {
    private var wallpaperWindows: [WallpaperWindow] = []
    private var statusItem: NSStatusItem!

    private let defaults = UserDefaults.standard
    private let themeKey = "LunaWallpaperTheme"
    private let pinInfoKey = "LunaWallpaperPinInfo"
    private let fullMoonKey = "LunaWallpaperFullMoon"
    private let launchAgentLabel = "com.collier.lunawallpaper"

    private var themeMode: String = "auto"
    private var isInfoPinned: Bool = false
    private var isFullMoon: Bool = false
    private var isUserPaused: Bool = false
    private var isScreenAsleep: Bool = false

    // Menu items we update state on
    private var themeItems: [String: NSMenuItem] = [:]
    private var pinInfoItem: NSMenuItem!
    private var fullMoonItem: NSMenuItem!
    private var pauseItem: NSMenuItem!
    private var launchAtLoginItem: NSMenuItem!

    private var webRootURL: URL {
        if let bundled = Bundle.main.resourceURL?.appendingPathComponent("web"),
           FileManager.default.fileExists(atPath: bundled.appendingPathComponent("index.html").path) {
            return bundled
        }
        // Fallback for running binary directly during dev
        let fallback = URL(fileURLWithPath: "/Users/collier/moon/dist")
        return fallback
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        // Restore persisted settings
        themeMode = defaults.string(forKey: themeKey) ?? "auto"
        isInfoPinned = defaults.bool(forKey: pinInfoKey)
        isFullMoon = defaults.bool(forKey: fullMoonKey)

        setupMenuBar()
        ensureDarkMenuBarBackdrop()
        rebuildWallpaperWindows()
        registerNotifications()
    }

    func applicationWillTerminate(_ notification: Notification) {
        for win in wallpaperWindows {
            win.close()
        }
        wallpaperWindows.removeAll()
    }

    // MARK: - Notifications (Monitors & Sleep/Wake)

    private func registerNotifications() {
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleScreenChange),
            name: NSApplication.didChangeScreenParametersNotification,
            object: nil
        )

        let wsnc = NSWorkspace.shared.notificationCenter
        wsnc.addObserver(self, selector: #selector(handleSleep), name: NSWorkspace.screensDidSleepNotification, object: nil)
        wsnc.addObserver(self, selector: #selector(handleSleep), name: NSWorkspace.willSleepNotification, object: nil)
        wsnc.addObserver(self, selector: #selector(handleWake), name: NSWorkspace.screensDidWakeNotification, object: nil)
        wsnc.addObserver(self, selector: #selector(handleWake), name: NSWorkspace.didWakeNotification, object: nil)
    }

    @objc private func handleScreenChange() {
        ensureDarkMenuBarBackdrop()
        rebuildWallpaperWindows()
    }

    /// Sets a solid pure-black static wallpaper underneath our live WebGL windows on every screen
    /// so macOS renders the menu bar at the top of each display in pure black with light text
    /// (preventing light-wallpaper frosted scrims and dark menu bar text on external monitors).
    private func ensureDarkMenuBarBackdrop() {
        let fm = FileManager.default
        guard let appSupport = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask).first else {
            return
        }
        let dir = appSupport.appendingPathComponent("LunaWallpaper", isDirectory: true)
        let blackURL = dir.appendingPathComponent("black.png")

        if !fm.fileExists(atPath: blackURL.path) {
            try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
            let width = 16
            let height = 16
            if let rep = NSBitmapImageRep(
                bitmapDataPlanes: nil,
                pixelsWide: width,
                pixelsHigh: height,
                bitsPerSample: 8,
                samplesPerPixel: 4,
                hasAlpha: true,
                isPlanar: false,
                colorSpaceName: .deviceRGB,
                bytesPerRow: 0,
                bitsPerPixel: 0
            ) {
                NSGraphicsContext.saveGraphicsState()
                NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
                NSColor.black.setFill()
                NSRect(x: 0, y: 0, width: width, height: height).fill()
                NSGraphicsContext.restoreGraphicsState()
                if let pngData = rep.representation(using: .png, properties: [:]) {
                    try? pngData.write(to: blackURL, options: .atomic)
                }
            }
        }

        guard fm.fileExists(atPath: blackURL.path) else { return }

        let options: [NSWorkspace.DesktopImageOptionKey: Any] = [
            .imageScaling: NSImageScaling.scaleAxesIndependently.rawValue,
            .allowClipping: true,
            .fillColor: NSColor.black
        ]

        for screen in NSScreen.screens {
            let current = NSWorkspace.shared.desktopImageURL(for: screen)
            if current?.standardizedFileURL != blackURL.standardizedFileURL {
                try? NSWorkspace.shared.setDesktopImageURL(blackURL, for: screen, options: options)
            }
        }
    }

    @objc private func handleSleep() {
        isScreenAsleep = true
        applyPauseState()
    }

    @objc private func handleWake() {
        isScreenAsleep = false
        applyPauseState()
        // Refresh ephemeris immediately on wake
        evalAll("if (window.lunaUI) window.lunaUI.updateData();")
    }

    // MARK: - Window Management

    private func rebuildWallpaperWindows() {
        for win in wallpaperWindows {
            win.orderOut(nil)
            win.close()
        }
        wallpaperWindows.removeAll()

        let root = webRootURL
        for screen in NSScreen.screens {
            let win = WallpaperWindow(screen: screen, webRootURL: root)
            win.webView.navigationDelegate = self
            win.orderBack(nil)
            wallpaperWindows.append(win)
        }
    }

    // Apply saved state once each WebView finishes loading
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self, weak webView] in
            guard let self = self, let webView = webView else { return }
            self.applySavedState(to: webView)
        }
    }

    private func applySavedState(to webView: WKWebView) {
        let js = """
        (function() {
            if (window.lunaUI) {
                window.lunaUI.setTheme('\(themeMode)');
                if (\(isInfoPinned ? "true" : "false")) {
                    window.lunaUI.showInfo();
                    if (window.lunaUI.hideTimeout) {
                        clearTimeout(window.lunaUI.hideTimeout);
                        window.lunaUI.hideTimeout = null;
                    }
                }
            }
            if (window.lunarRenderer && Boolean(window.lunarRenderer.forceFullMoon) !== \(isFullMoon ? "true" : "false")) {
                window.lunarRenderer.toggleFullMoon();
                if (window.lunaUI) window.lunaUI.updateData();
            }
            if (window.lunaWallpaper) {
                window.lunaWallpaper.setPaused(\((isUserPaused || isScreenAsleep) ? "true" : "false"));
            }
        })();
        """
        webView.evaluateJavaScript(js, completionHandler: nil)
    }

    private func evalAll(_ script: String) {
        for win in wallpaperWindows {
            win.webView.evaluateJavaScript(script, completionHandler: nil)
        }
    }

    // MARK: - Menu Bar UI

    private func setupMenuBar() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        if let button = statusItem.button {
            if let img = NSImage(systemSymbolName: "moon.stars.fill", accessibilityDescription: "Luna Wallpaper") {
                img.isTemplate = true
                button.image = img
            } else {
                button.title = "☾"
            }
            button.toolTip = "Luna Living Wallpaper"
        }

        let menu = NSMenu()

        let header = NSMenuItem(title: "Luna Living Wallpaper", action: nil, keyEquivalent: "")
        header.isEnabled = false
        menu.addItem(header)
        menu.addItem(NSMenuItem.separator())

        // Info overlay controls
        let peekItem = NSMenuItem(title: "Peek Time & Phase (8s)", action: #selector(peekInfo), keyEquivalent: "i")
        peekItem.target = self
        menu.addItem(peekItem)

        pinInfoItem = NSMenuItem(title: "Always Show Info Overlay", action: #selector(togglePinInfo), keyEquivalent: "")
        pinInfoItem.target = self
        pinInfoItem.state = isInfoPinned ? .on : .off
        menu.addItem(pinInfoItem)

        menu.addItem(NSMenuItem.separator())

        // Sky theme submenu
        let themeMenu = NSMenu()
        let themes: [(id: String, title: String)] = [
            ("auto", "Auto (Real-Time Sky)"),
            ("day", "Day Sky"),
            ("sunset", "Sunset / Twilight"),
            ("night", "Deep Space Night")
        ]
        for t in themes {
            let item = NSMenuItem(title: t.title, action: #selector(selectTheme(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = t.id
            item.state = (t.id == themeMode) ? .on : .off
            themeMenu.addItem(item)
            themeItems[t.id] = item
        }
        let themeParent = NSMenuItem(title: "Sky Atmosphere", action: nil, keyEquivalent: "")
        themeParent.submenu = themeMenu
        menu.addItem(themeParent)

        // Full Moon calibration toggle
        fullMoonItem = NSMenuItem(title: "Full Moon Preview", action: #selector(toggleFullMoon), keyEquivalent: "f")
        fullMoonItem.target = self
        fullMoonItem.state = isFullMoon ? .on : .off
        menu.addItem(fullMoonItem)

        menu.addItem(NSMenuItem.separator())

        // Pause / Resume
        pauseItem = NSMenuItem(title: "Pause Animation", action: #selector(togglePause), keyEquivalent: "p")
        pauseItem.target = self
        menu.addItem(pauseItem)

        // Launch at Login
        launchAtLoginItem = NSMenuItem(title: "Launch at Login", action: #selector(toggleLaunchAtLogin), keyEquivalent: "")
        launchAtLoginItem.target = self
        launchAtLoginItem.state = isLaunchAgentInstalled() ? .on : .off
        menu.addItem(launchAtLoginItem)

        menu.addItem(NSMenuItem.separator())

        let quitItem = NSMenuItem(title: "Quit Luna Wallpaper", action: #selector(quitApp), keyEquivalent: "q")
        quitItem.target = self
        menu.addItem(quitItem)

        statusItem.menu = menu
    }

    // MARK: - Menu Actions

    @objc private func peekInfo() {
        isInfoPinned = false
        defaults.set(false, forKey: pinInfoKey)
        pinInfoItem.state = .off
        evalAll("if (window.lunaUI) window.lunaUI.showInfo();")
    }

    @objc private func togglePinInfo() {
        isInfoPinned.toggle()
        defaults.set(isInfoPinned, forKey: pinInfoKey)
        pinInfoItem.state = isInfoPinned ? .on : .off

        if isInfoPinned {
            evalAll("""
            if (window.lunaUI) {
                window.lunaUI.showInfo();
                if (window.lunaUI.hideTimeout) {
                    clearTimeout(window.lunaUI.hideTimeout);
                    window.lunaUI.hideTimeout = null;
                }
            }
            """)
        } else {
            evalAll("if (window.lunaUI) window.lunaUI.hideInfo();")
        }
    }

    @objc private func selectTheme(_ sender: NSMenuItem) {
        guard let mode = sender.representedObject as? String else { return }
        themeMode = mode
        defaults.set(mode, forKey: themeKey)
        for (id, item) in themeItems {
            item.state = (id == mode) ? .on : .off
        }
        evalAll("if (window.lunaUI) window.lunaUI.setTheme('\(mode)');")
    }

    @objc private func toggleFullMoon() {
        isFullMoon.toggle()
        defaults.set(isFullMoon, forKey: fullMoonKey)
        fullMoonItem.state = isFullMoon ? .on : .off
        evalAll("""
        if (window.lunarRenderer && Boolean(window.lunarRenderer.forceFullMoon) !== \(isFullMoon ? "true" : "false")) {
            window.lunarRenderer.toggleFullMoon();
            if (window.lunaUI) window.lunaUI.updateData();
        }
        """)
    }

    @objc private func togglePause() {
        isUserPaused.toggle()
        pauseItem.title = isUserPaused ? "Resume Animation" : "Pause Animation"
        applyPauseState()
    }

    private func applyPauseState() {
        let shouldPause = isUserPaused || isScreenAsleep
        evalAll("if (window.lunaWallpaper) window.lunaWallpaper.setPaused(\(shouldPause ? "true" : "false"));")
    }

    // MARK: - Launch at Login (LaunchAgent)

    private var launchAgentURL: URL {
        FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/LaunchAgents/\(launchAgentLabel).plist")
    }

    private func isLaunchAgentInstalled() -> Bool {
        FileManager.default.fileExists(atPath: launchAgentURL.path)
    }

    @objc private func toggleLaunchAtLogin() {
        let fm = FileManager.default
        if isLaunchAgentInstalled() {
            try? fm.removeItem(at: launchAgentURL)
            launchAtLoginItem.state = .off
            return
        }

        let appBundlePath = Bundle.main.bundlePath
        let executablePath = Bundle.main.executablePath ?? "\(appBundlePath)/Contents/MacOS/LunaWallpaper"
        let plist: [String: Any] = [
            "Label": launchAgentLabel,
            "ProgramArguments": [executablePath],
            "RunAtLoad": true,
            "KeepAlive": false
        ]

        let agentsDir = launchAgentURL.deletingLastPathComponent()
        try? fm.createDirectory(at: agentsDir, withIntermediateDirectories: true)
        if let data = try? PropertyListSerialization.data(fromPropertyList: plist, format: .xml, options: 0) {
            try? data.write(to: launchAgentURL)
            launchAtLoginItem.state = .on
        }
    }

    @objc private func quitApp() {
        NSApp.terminate(nil)
    }
}

// MARK: - Entry Point

let app = NSApplication.shared
app.setActivationPolicy(.accessory) // Menu bar app: no Dock icon, no Cmd+Tab clutter
let delegate = AppDelegate()
app.delegate = delegate
app.run()

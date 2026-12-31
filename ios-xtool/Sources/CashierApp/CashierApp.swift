import SwiftUI
import WebKit
import UserNotifications
import LocalAuthentication
import AVFoundation
import Security

@MainActor final class NotificationManager: NSObject, UNUserNotificationCenterDelegate {
    @MainActor static let shared = NotificationManager()

    func configure() {
        let center = UNUserNotificationCenter.current()
        center.delegate = self
        center.getNotificationSettings { settings in
            if settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional {
                DispatchQueue.main.async {
                    self.scheduleReminder(
                        loggedIn: false,
                        shopName: "كاشير",
                        salesText: "",
                        invoicesCount: 0,
                        debtText: ""
                    )
                }
            }
        }
    }

    func requestPermission(completion: @escaping @Sendable (Bool) -> Void) {
        let center = UNUserNotificationCenter.current()
        center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
            completion(granted)
        }
    }

    func getAuthorizationGranted(completion: @escaping @Sendable (Bool) -> Void) {
        UNUserNotificationCenter.current().getNotificationSettings { settings in
            let ok = settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional
            completion(ok)
        }
    }

    func scheduleReminder(
        loggedIn: Bool,
        shopName: String,
        salesText: String,
        invoicesCount: Int,
        debtText: String,
        customMessages: [[String: String]]? = nil
    ) {
        let center = UNUserNotificationCenter.current()
        let idsToClear = ["cashier.reminder.30m"] + (0..<12).map { "cashier.reminder.slot.\($0)" }
        center.removePendingNotificationRequests(withIdentifiers: idsToClear)

        var list: [(String, String)] = []
        if let customMessages, !customMessages.isEmpty {
            for item in customMessages {
                if let t = item["title"], let b = item["body"], !t.isEmpty, !b.isEmpty {
                    list.append((t, b))
                }
            }
        }

        if list.isEmpty {
            if loggedIn {
                list = [
                    ("ملخص حساباتك · \(shopName)", "مبيعات اليوم: \(salesText) · الفواتير: \(invoicesCount). افتح كاشير لمتابعة يومك!"),
                    ("متابعة الديون · \(shopName)", "إجمالي الديون المستحقة الآن: \(debtText). راجع دفتر الديون وتابع الزبائن المتأخرين."),
                    ("نصيحة سريعة · \(shopName)", "سجّل مصاريفك ومشترياتك أولاً بأول لتحصل على صافي ربح دقيق."),
                    ("بياناتك في أمان", "كل فواتيرك تُحفظ محلياً وتُزامن تلقائياً مع حسابك فور توفر الإنترنت.")
                ]
            } else {
                list = [
                    ("كاشير · ابدأ شهرك المجاني", "نظّم مبيعاتك وفواتيرك ودفتر الديون بسهولة وبدون إنترنت! جرّب النظام مجاناً لمدة شهر."),
                    ("وداعاً للدفاتر الورقية!", "سجّل كل فاتورة ودين وسداد بضغطة زر واعرف أرباحك الصافية بدقة."),
                    ("يعمل حتى بدون إنترنت", "انقطع النت؟ لا مشكلة! كاشير يستمر في البيع ويزامن البيانات تلقائياً لاحقاً."),
                    ("دفتر ديون ذكي", "أضف زبائنك وحدّد سقف الدين وأرسل كشف حساب عبر واتساب بضغطة واحدة.")
                ]
            }
        }

        let slotCount = min(12, max(list.count, 8))
        for i in 0..<slotCount {
            let pair = list[i % list.count]
            let content = UNMutableNotificationContent()
            content.sound = .default
            content.title = pair.0
            content.body = pair.1
            let delay = TimeInterval((i + 1) * 1800)
            let trigger = UNTimeIntervalNotificationTrigger(timeInterval: delay, repeats: false)
            let req = UNNotificationRequest(identifier: "cashier.reminder.slot.\(i)", content: content, trigger: trigger)
            center.add(req)
        }
    }

    func notifyNow(title: String, body: String, id: String? = nil) {
        let center = UNUserNotificationCenter.current()
        let content = UNMutableNotificationContent()
        content.sound = .default
        content.title = title
        content.body = body
        let identifier = id ?? "cashier.alert.\(Int(Date().timeIntervalSince1970 * 1000))"
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: 1, repeats: false)
        let request = UNNotificationRequest(identifier: identifier, content: content, trigger: trigger)
        center.add(request)
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        completionHandler([.banner, .sound])
    }
}

@main
struct CashierAppMain: App {
    init() {
        NotificationManager.shared.configure()
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
        }
    }
}

struct ContentView: View {
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        ZStack {
            (colorScheme == .dark ? Color(red: 0.024, green: 0.11, blue: 0.129) : Color(red: 0.949, green: 0.984, blue: 0.973))
                .ignoresSafeArea()
            CashierWebView()
                .ignoresSafeArea()
        }
    }
}

/// A random id kept in the Keychain. Unlike app storage it survives deleting and reinstalling
/// the app, so one iPhone gets one free month. The server only ever sees a hash of it.
enum CashierHardwareId {
    private static let service = "com.cashier.app.device"
    private static let account = "hardware-id"

    static func value() -> String {
        if let existing = read() { return existing }
        let fresh = UUID().uuidString
        save(fresh)
        return read() ?? fresh
    }

    private static func read() -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data,
              let text = String(data: data, encoding: .utf8),
              !text.isEmpty else {
            return nil
        }
        return text
    }

    private static func save(_ text: String) {
        let attrs: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecValueData as String: Data(text.utf8),
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
        ]
        SecItemAdd(attrs as CFDictionary, nil)
    }
}

struct CashierWebView: UIViewRepresentable {
    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeUIView(context: Context) -> WKWebView {
        let prefs = WKWebpagePreferences()
        prefs.allowsContentJavaScript = true

        let config = WKWebViewConfiguration()
        config.defaultWebpagePreferences = prefs
        config.allowsInlineMediaPlayback = true
        config.websiteDataStore = .default()
        config.preferences.setValue(true, forKey: "allowFileAccessFromFileURLs")
        config.userContentController.add(context.coordinator, name: "cashierShare")
        config.userContentController.add(context.coordinator, name: "cashierNotify")
        config.userContentController.add(context.coordinator, name: "cashierNotifyNow")
        config.userContentController.add(context.coordinator, name: "cashierPrint")
        config.userContentController.add(context.coordinator, name: "cashierDevice")
        let hardwareScript = WKUserScript(
            source: "window.__cashierHardwareId = \"\(CashierHardwareId.value())\";",
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )
        config.userContentController.addUserScript(hardwareScript)

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.uiDelegate = context.coordinator
        webView.allowsBackForwardNavigationGestures = false
        webView.allowsLinkPreview = false
        webView.scrollView.bounces = false
        webView.scrollView.alwaysBounceVertical = false
        webView.scrollView.alwaysBounceHorizontal = false
        webView.scrollView.showsVerticalScrollIndicator = false
        webView.scrollView.showsHorizontalScrollIndicator = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.isOpaque = false
        webView.backgroundColor = .clear

        if let indexURL = Bundle.module.url(forResource: "index", withExtension: "html", subdirectory: "WebAssets") {
            webView.loadFileURL(indexURL, allowingReadAccessTo: indexURL.deletingLastPathComponent())
        }

        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            if message.name == "cashierShare", let dict = message.body as? [String: Any] {
                let filename = (dict["filename"] as? String) ?? "cashier-backup.json"
                let content = (dict["content"] as? String) ?? "{}"
                let tempURL = FileManager.default.temporaryDirectory.appendingPathComponent(filename)
                if let base64 = dict["base64"] as? String, let data = Data(base64Encoded: base64) {
                    try? data.write(to: tempURL, options: .atomic)
                } else {
                    try? content.write(to: tempURL, atomically: true, encoding: .utf8)
                }

                DispatchQueue.main.async {
                    guard let scene = UIApplication.shared.connectedScenes.first as? UIWindowScene,
                          let rootVC = scene.windows.first(where: { $0.isKeyWindow })?.rootViewController else {
                        return
                    }
                    let activityVC = UIActivityViewController(activityItems: [tempURL], applicationActivities: nil)
                    if let pop = activityVC.popoverPresentationController {
                        pop.sourceView = rootVC.view
                        pop.sourceRect = CGRect(x: rootVC.view.bounds.midX, y: rootVC.view.bounds.midY, width: 0, height: 0)
                        pop.permittedArrowDirections = []
                    }
                    rootVC.present(activityVC, animated: true)
                }
            } else if message.name == "cashierPrint", let webView = message.webView {
                let dict = message.body as? [String: Any]
                let info = UIPrintInfo.printInfo()
                info.outputType = .general
                info.jobName = (dict?["jobName"] as? String) ?? "كاشير"

                let controller = UIPrintInteractionController.shared
                controller.printInfo = info
                controller.printFormatter = webView.viewPrintFormatter()
                if UIDevice.current.userInterfaceIdiom == .pad {
                    let middle = CGRect(x: webView.bounds.midX, y: webView.bounds.midY, width: 1, height: 1)
                    controller.present(from: middle, in: webView, animated: true, completionHandler: nil)
                } else {
                    controller.present(animated: true, completionHandler: nil)
                }
            } else if message.name == "cashierNotify", let dict = message.body as? [String: Any] {
                let loggedIn = (dict["loggedIn"] as? Bool) ?? false
                let shopName = (dict["shopName"] as? String) ?? "كاشير"
                let salesText = (dict["salesText"] as? String) ?? ""
                let invoicesCount = (dict["invoicesCount"] as? Int) ?? 0
                let debtText = (dict["debtText"] as? String) ?? ""
                let customMessages = dict["messages"] as? [[String: String]]
                NotificationManager.shared.scheduleReminder(
                    loggedIn: loggedIn,
                    shopName: shopName,
                    salesText: salesText,
                    invoicesCount: invoicesCount,
                    debtText: debtText,
                    customMessages: customMessages
                )
            } else if message.name == "cashierNotifyNow", let dict = message.body as? [String: Any] {
                let title = (dict["title"] as? String) ?? "كاشير"
                let body = (dict["body"] as? String) ?? ""
                let id = dict["id"] as? String
                if !body.isEmpty {
                    NotificationManager.shared.notifyNow(title: title, body: body, id: id)
                }
            } else if message.name == "cashierDevice", let dict = message.body as? [String: Any], let webView = message.webView {
                let action = (dict["action"] as? String) ?? ""
                let cbId = (dict["cbId"] as? String) ?? ""
                let reason = (dict["reason"] as? String) ?? "تأكيد الهوية لفتح تطبيق كاشير"
                self.handleDeviceAction(action: action, cbId: cbId, reason: reason, webView: webView)
            }
        }

        @MainActor
        private func sendDeviceReply(webView: WKWebView, cbId: String, payload: [String: Any]) {
            guard !cbId.isEmpty,
                  let data = try? JSONSerialization.data(withJSONObject: payload),
                  let json = String(data: data, encoding: .utf8) else {
                return
            }
            let escapedId = cbId.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"")
            let js = "window.__cashierDeviceResolve && window.__cashierDeviceResolve(\"\(escapedId)\", \(json));"
            webView.evaluateJavaScript(js, completionHandler: nil)
        }

        @MainActor
        private func handleDeviceAction(action: String, cbId: String, reason: String, webView: WKWebView) {
            if action == "checkBiometric" {
                let ctx = LAContext()
                var err: NSError?
                let available = ctx.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &err)
                let biometryType: String
                if available {
                    switch ctx.biometryType {
                    case .faceID: biometryType = "FACE"
                    case .touchID: biometryType = "FINGERPRINT"
                    default: biometryType = "BIOMETRIC"
                    }
                } else {
                    biometryType = "NONE"
                }
                sendDeviceReply(webView: webView, cbId: cbId, payload: [
                    "available": available,
                    "biometryType": biometryType
                ])
            } else if action == "authenticate" {
                let ctx = LAContext()
                ctx.localizedFallbackTitle = "استخدام كلمة المرور"
                var err: NSError?
                guard ctx.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &err) else {
                    sendDeviceReply(webView: webView, cbId: cbId, payload: [
                        "ok": false,
                        "error": "البصمة غير متوفرة حالياً على هذا الجهاز"
                    ])
                    return
                }
                ctx.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: reason) { success, authError in
                    let nsErr = authError as NSError?
                    let cancelled = nsErr?.code == LAError.userCancel.rawValue
                        || nsErr?.code == LAError.userFallback.rawValue
                        || nsErr?.code == LAError.systemCancel.rawValue
                    Task { @MainActor in
                        if success {
                            self.sendDeviceReply(webView: webView, cbId: cbId, payload: ["ok": true])
                        } else {
                            self.sendDeviceReply(webView: webView, cbId: cbId, payload: [
                                "ok": false,
                                "cancelled": cancelled,
                                "error": cancelled ? "تم إلغاء التحقق" : "تعذر التحقق من البصمة"
                            ])
                        }
                    }
                }
            } else if action == "getPermissionStatus" {
                let camOk = AVCaptureDevice.authorizationStatus(for: .video) == .authorized
                NotificationManager.shared.getAuthorizationGranted { notifOk in
                    Task { @MainActor in
                        self.sendDeviceReply(webView: webView, cbId: cbId, payload: [
                            "camera": camOk,
                            "notifications": notifOk
                        ])
                    }
                }
            } else if action == "requestPermissions" {
                let currentCam = AVCaptureDevice.authorizationStatus(for: .video)
                let requestNotif: (@Sendable (Bool) -> Void) = { camGranted in
                    Task { @MainActor in
                        NotificationManager.shared.requestPermission { notifGranted in
                            Task { @MainActor in
                                self.sendDeviceReply(webView: webView, cbId: cbId, payload: [
                                    "camera": camGranted,
                                    "notifications": notifGranted
                                ])
                            }
                        }
                    }
                }
                if currentCam == .notDetermined {
                    AVCaptureDevice.requestAccess(for: .video) { granted in
                        requestNotif(granted)
                    }
                } else {
                    requestNotif(currentCam == .authorized)
                }
            }
        }

        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction,
            decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void
        ) {
            guard let url = navigationAction.request.url else {
                decisionHandler(.allow)
                return
            }
            if url.isFileURL {
                decisionHandler(.allow)
                return
            }
            if url.scheme == "http" || url.scheme == "https" || url.scheme == "tel" || url.scheme == "mailto" {
                UIApplication.shared.open(url)
                decisionHandler(.cancel)
                return
            }
            decisionHandler(.allow)
        }

        func webView(
            _ webView: WKWebView,
            requestMediaCapturePermissionFor origin: WKSecurityOrigin,
            initiatedByFrame frame: WKFrameInfo,
            type: WKMediaCaptureType,
            decisionHandler: @escaping @MainActor (WKPermissionDecision) -> Void
        ) {
            decisionHandler(.grant)
        }

        func webView(
            _ webView: WKWebView,
            runJavaScriptAlertPanelWithMessage message: String,
            initiatedByFrame frame: WKFrameInfo,
            completionHandler: @escaping @MainActor () -> Void
        ) {
            let alert = UIAlertController(title: "كاشير", message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "حسناً", style: .default) { _ in
                completionHandler()
            })
            presentAlert(alert)
        }

        func webView(
            _ webView: WKWebView,
            runJavaScriptConfirmPanelWithMessage message: String,
            initiatedByFrame frame: WKFrameInfo,
            completionHandler: @escaping @MainActor (Bool) -> Void
        ) {
            let alert = UIAlertController(title: "كاشير", message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "إلغاء", style: .cancel) { _ in
                completionHandler(false)
            })
            alert.addAction(UIAlertAction(title: "تأكيد", style: .default) { _ in
                completionHandler(true)
            })
            presentAlert(alert)
        }

        private func presentAlert(_ alert: UIAlertController) {
            DispatchQueue.main.async {
                guard let scene = UIApplication.shared.connectedScenes.first as? UIWindowScene,
                      let rootVC = scene.windows.first(where: { $0.isKeyWindow })?.rootViewController else {
                    return
                }
                rootVC.present(alert, animated: true)
            }
        }
    }
}

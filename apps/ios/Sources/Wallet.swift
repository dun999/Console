import CallKit
import SwiftUI
import WebKit

@main
struct Wallet: App {
    var body: some Scene {
        WindowGroup { WalletView() }
    }
}

struct WalletView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> WalletController { WalletController() }
    func updateUIViewController(_ controller: WalletController, context: Context) {}
}

final class WalletController: UIViewController, WKNavigationDelegate, CXCallObserverDelegate {
    private let calls = CXCallObserver()
    private let web = WKWebView()
    private let host = Bundle.main.object(forInfoDictionaryKey: "WalletHost") as? String

    override func viewDidLoad() {
        super.viewDidLoad()
        guard let host, !host.isEmpty,
              let url = URL(string: "https://\(host)/app"), url.host == host else {
            fatalError("Set WALLET_HOST to the wallet HTTPS hostname")
        }
        view = web
        web.navigationDelegate = self
        web.allowsBackForwardNavigationGestures = true
        calls.setDelegate(self, queue: .main)
        NotificationCenter.default.addObserver(self, selector: #selector(publish),
            name: UIApplication.didBecomeActiveNotification, object: nil)
        web.load(URLRequest(url: url))
    }

    private func wallet(_ url: URL?) -> Bool {
        url?.scheme == "https" && url?.host == host && (url?.port ?? 443) == 443
    }

    @objc private func publish() {
        guard wallet(web.url) else { return }
        let active = calls.calls.contains { !$0.hasEnded && ($0.hasConnected || $0.isOutgoing) }
        web.evaluateJavaScript("""
            window.consoleCallActive = \(active);
            window.dispatchEvent(new Event('console-call-change'));
            """)
    }

    func callObserver(_ callObserver: CXCallObserver, callChanged call: CXCall) { publish() }
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) { publish() }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { publish() }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        if action.targetFrame?.isMainFrame == false || wallet(url) {
            decisionHandler(.allow)
            return
        }
        if let url, url.scheme == "https", action.navigationType == .linkActivated {
            UIApplication.shared.open(url)
        }
        decisionHandler(.cancel)
    }
}


import AVFoundation
import UniformTypeIdentifiers
import QuickLook

// Separate video-only publisher. The existing WebView owns the microphone and call.
@objc(MokubicoScreenPlugin)
public final class MokubicoScreenPlugin: CAPPlugin, CAPBridgedPlugin,
    UIDocumentPickerDelegate, QLPreviewControllerDataSource, QLPreviewControllerDelegate {
    public let identifier = "MokubicoScreenPlugin"
    public let jsName = "MokubicoScreen"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "preview", returnType: CAPPluginReturnPromise)
    ]
    private var active: LiveKit.Room?
    private var key: String?
    private var document: URL?
    private weak var modal: UIViewController?
    private var monitor: Task<Void, Never>?

    @objc func start(_ call: CAPPluginCall) {
        Task { @MainActor in
            if #unavailable(iOS 27.0) {
                guard let plugins = Bundle.main.builtInPlugInsURL,
                      FileManager.default.fileExists(atPath: plugins.appendingPathComponent("Broadcast.appex").path)
                else { call.reject("extension-required"); return }
            }
            guard active == nil, let id = call.getString("session"),
                  let token = call.getString("token"), let url = call.getString("url"),
                  URL(string: url)?.scheme == "wss" else { call.reject("unavailable"); return }
            let room = LiveKit.Room()
            key = id
            active = room
            do {
                try await room.connect(url: url, token: token)
                guard active === room else { throw CancellationError() }
                let audio = AVAudioSession.sharedInstance()
                if audio.category != .playAndRecord {
                    try audio.setCategory(.playAndRecord, mode: .voiceChat,
                                          options: [.allowBluetooth, .defaultToSpeaker])
                }
                try audio.setActive(true)
                try await room.localParticipant.setScreenShare(enabled: true)
                guard active === room else { throw CancellationError() }
                call.resolve()
                monitor = Task { @MainActor [weak self] in
                    var started = false
                    for tick in 0..<14400 {
                        try? await Task.sleep(nanoseconds: 500_000_000)
                        guard !Task.isCancelled, self?.active === room else { return }
                        // Stop if the host WebView left or reloaded while the app was backgrounded.
                        if let identity = room.localParticipant.identity?.stringValue,
                           identity.hasPrefix("screen:"), tick > 6,
                           !room.remoteParticipants.keys.contains(where: { $0.stringValue == String(identity.dropFirst(7)) }) { break }
                        let sharing = !room.localParticipant.videoTracks.isEmpty
                        if room.connectionState == .disconnected || (!sharing && (started || tick >= 120)) { break }
                        started = started || sharing
                    }
                    if self?.active === room { await self?.finish() }
                }
            } catch {
                if active === room { await finish() } else { await room.disconnect() }
                call.reject("cancelled")
            }
        }
    }

    @MainActor private func finish() async {
        guard let room = active else { return }
        monitor?.cancel()
        monitor = nil
        let previous = key
        key = nil
        active = nil
        modal?.dismiss(animated: false)
        clean()
        try? await room.localParticipant.setScreenShare(enabled: false)
        await room.disconnect()
        if let previous { notifyListeners("ended", data: ["session": previous]) }
    }

    @objc func stop(_ call: CAPPluginCall) {
        Task { @MainActor in
            if key == call.getString("session") { await finish() }
            call.resolve()
        }
    }

    @objc func preview(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self, active != nil, let vc = bridge?.viewController,
                  vc.presentedViewController == nil else { call.reject("unavailable"); return }
            let types = ["pdf","docx","xlsx","pptx","doc","xls","ppt"].compactMap { UTType(filenameExtension: $0) }
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: types, asCopy: true)
            picker.delegate = self
            modal = picker
            vc.present(picker, animated: true)
            call.resolve()
        }
    }

    private func clean() {
        if let document { try? FileManager.default.removeItem(at: document) }
        document = nil
    }
    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let url = urls.first else { return }
        clean()
        document = url
        guard active != nil, QLPreviewController.canPreview(url as NSURL),
              let vc = bridge?.viewController else { clean(); return }
        let viewer = QLPreviewController()
        viewer.dataSource = self
        viewer.delegate = self
        modal = viewer
        controller.dismiss(animated: true) { [weak self] in
            if self?.active != nil { vc.present(viewer, animated: true) }
        }
    }
    public func numberOfPreviewItems(in controller: QLPreviewController) -> Int { document == nil ? 0 : 1 }
    public func previewController(_ controller: QLPreviewController, previewItemAt index: Int) -> QLPreviewItem {
        (document ?? URL(fileURLWithPath: "/dev/null")) as NSURL
    }
    public func previewControllerDidDismiss(_ controller: QLPreviewController) { clean() }
}

// Copied only to the generated KOSOLOLA target; never linked into YAMILOOK.
import UIKit
import PushKit
import CallKit
import AVFoundation

final class KosololaCallCoordinator: NSObject, PKPushRegistryDelegate, CXProviderDelegate {
    static let shared = KosololaCallCoordinator()
    private let preference = "kosolola.voip.enabled"
    private var registry: PKPushRegistry?
    private var provider: CXProvider!
    private var token: String?
    private var pending: [UUID: CXAnswerCallAction] = [:]
    private var calls: [UUID: Date] = [:]
    private var answered = Set<UUID>()
    private var events: [[String: Any]] = []
    private weak var plugin: KosololaCallKitPlugin?

#if canImport(LiveKit)
    private var voice: LockedVoice?
    private var videoCalls = Set<UUID>()
    func updateSession(_ call: CAPPluginCall) {
        guard let user = call.getString("user"), UUID(uuidString:user) != nil,
              let access = call.getString("access"), !access.isEmpty,
              let expires = call.getDouble("expires"), expires > Date().timeIntervalSince1970,
              UserDefaults.standard.bool(forKey:preference)
        else { VoiceSession.clear(); call.resolve(); return }
        if let current = voice, current.session.user != user { finish(current.id, reason:.failed) }
        let value = VoiceSession(user:user,access:access,expires:expires)
        if value.save() { call.resolve() } else { call.reject("Session unavailable") }
    }
    private func stopVoice(_ id: UUID) {
        videoCalls.remove(id)
        if let current = voice, current.id == id {
            voice = nil
            current.stop()
        }
    }
    private func beginVoice(_ id: UUID, _ session: VoiceSession) {
        guard voice == nil else { finish(id, reason:.failed); return }
        let current = LockedVoice(id,session)
        voice = current
        current.beginSetup()
        AudioManager.shared.audioSession.isAutomaticConfigurationEnabled = false
        do { try current.route(false) } catch { finish(id, reason:.failed); return }
        guard resolveAnswer(id,allowed:true) else { stopVoice(id); return }
        DispatchQueue.main.asyncAfter(deadline:.now()+20) { [weak self, weak current] in
            guard let self = self, let current = current, self.voice === current, !current.connected else { return }
            self.finish(id,reason:.failed)
        }
    }
    private func activateVoice(_ current: LockedVoice) {
        do { try current.route(true) } catch { finish(current.id, reason:.failed); return }
        guard current.work == nil else { return }
        current.work = Task { @MainActor [weak self, weak current] in
            guard let current = current else { return }
            do { try await current.join() } catch {
                if self?.voice === current { self?.finish(current.id,reason:.failed) }
                return
            }
            if self?.voice === current { self?.finish(current.id,reason:.remoteEnded) }
        }
    }
#endif
    override init() {
        super.init()
        let configuration = CXProviderConfiguration(localizedName: "KOSOLOLA")
        configuration.supportsVideo = true
        configuration.supportedHandleTypes = [.generic]
        configuration.maximumCallGroups = 1
        configuration.maximumCallsPerCallGroup = 1
        configuration.includesCallsInRecents = false
        provider = CXProvider(configuration: configuration)
        provider.setDelegate(self, queue: .main)
    }
    func restore() { if UserDefaults.standard.bool(forKey: preference) { start() } }
    func attach(_ plugin: KosololaCallKitPlugin) { self.plugin = plugin }
    func start() {
        UserDefaults.standard.set(true, forKey: preference)
        guard registry == nil else { return }
        let value = PKPushRegistry(queue: .main)
        value.delegate = self
        registry = value
        value.desiredPushTypes = [.voIP]
    }
    func stop() {
#if canImport(LiveKit)
        VoiceSession.clear()
#endif

        UserDefaults.standard.removeObject(forKey: preference)
        registry?.desiredPushTypes = []
        registry?.delegate = nil
        registry = nil
        token = nil
        for id in Array(calls.keys) { finish(id, reason: .failed) }
        events.removeAll()
        changed()
    }
    func snapshot() -> [String: Any] {
        var result: [String: Any] = [
            "token": token ?? "", "enabled": UserDefaults.standard.bool(forKey: preference),
            "ringing": calls.keys.filter { !answered.contains($0) }.map { $0.uuidString.lowercased() },
            "events": events
        ]
#if canImport(LiveKit)
        if let current = voice { result["nativeVoice"] = current.id.uuidString.lowercased() }
#endif
        events.removeAll()
        return result
    }
    private func changed() { plugin?.signalChange() }
    private func enqueue(_ kind: String, _ id: UUID) {
        events.append(["kind": kind, "callId": id.uuidString.lowercased()])
        if events.count > 20 { events.removeFirst(events.count - 20) }
        changed()
    }
    func pushRegistry(_ registry: PKPushRegistry, didUpdate pushCredentials: PKPushCredentials, for type: PKPushType) {
        guard type == .voIP, self.registry === registry else { return }
        token = pushCredentials.token.map { String(format: "%02x", $0) }.joined()
        changed()
    }
    func pushRegistry(_ registry: PKPushRegistry, didInvalidatePushTokenFor type: PKPushType) {
        guard type == .voIP else { return }
        token = nil
        changed()
    }
    func pushRegistry(_ registry: PKPushRegistry, didReceiveIncomingPushWith payload: PKPushPayload, for type: PKPushType, completion: @escaping () -> Void) {
        guard type == .voIP else { completion(); return }
        let data = payload.dictionaryPayload
        let ticket = (data["ringTicket"] as? String).flatMap(UUID.init(uuidString:))
        let parsedId = (data["callId"] as? String).flatMap(UUID.init(uuidString:))
        let id = parsedId ?? UUID()
        let expiry = Date(timeIntervalSince1970: (data["expiresAt"] as? Double ?? 0) / 1000)
        let now = Date()
        let valid = parsedId != nil && data["type"] as? String == "incoming-call"
            && expiry > now && expiry.timeIntervalSince(now) <= 90
            && UserDefaults.standard.bool(forKey: preference)
        let update = CXCallUpdate()
        update.remoteHandle = CXHandle(type: .generic, value: "KOSOLOLA")
        update.localizedCallerName = "Chamada KOSOLOLA"
        update.hasVideo = data["video"] as? Bool ?? false
        update.supportsHolding = false
        update.supportsGrouping = false
        update.supportsUngrouping = false
        update.supportsDTMF = false
        // Apple requires reporting every VoIP invitation immediately, including one
        // that arrived late. Invalid/expired invitations are ended immediately.
        let duplicate = calls[id] != nil
        if valid && !duplicate { calls[id] = expiry }
#if canImport(LiveKit)
        if valid && !duplicate && update.hasVideo { videoCalls.insert(id) }
#endif

        provider.reportNewIncomingCall(with: id, update: update) { [weak self] error in
            DispatchQueue.main.async {
                guard let self = self else { completion(); return }
                if !valid {
                    if error == nil { self.provider.reportCall(with:id, endedAt: Date(), reason: .failed) }
                } else if error != nil {
                    if !duplicate && !self.answered.contains(id) {
                        self.calls.removeValue(forKey:id)
#if canImport(LiveKit)
                        self.videoCalls.remove(id)
#endif
                    }
                } else {
                    if !duplicate, let ticket = ticket {
                        self.watchRing(id, ticket: ticket, expiry: expiry)
                    }
                    self.changed()
                    DispatchQueue.main.asyncAfter(deadline: .now() + max(0, expiry.timeIntervalSinceNow)) { [weak self] in
                        guard let self = self, !self.answered.contains(id), self.calls[id] != nil else { return }
                        self.finish(id, reason: .unanswered)
                    }
                }
                completion()
            }
        }
    }
    // Keep checking during the finite background time granted by iOS, even
    // when WebKit's JS timers are suspended. Only the packaged URL is trusted.
    private var ringTasks: [UUID: UIBackgroundTaskIdentifier] = [:]
    private func releaseTime(_ id: UUID) {
        if let task = ringTasks.removeValue(forKey: id), task != .invalid {
            UIApplication.shared.endBackgroundTask(task)
        }
    }
    private func watchRing(_ id: UUID, ticket: UUID, expiry: Date) {
        guard calls[id] == expiry, !answered.contains(id),
              let raw = Bundle.main.object(forInfoDictionaryKey: "RingStatusURL") as? String,
              let url = URL(string: raw), url.scheme == "https",
              let key = Bundle.main.object(forInfoDictionaryKey: "RingPublicKey") as? String else { return }
        ringTasks[id] = UIApplication.shared.beginBackgroundTask(withName: "RingStatus") { [weak self] in
            self?.releaseTime(id)
        }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 3)
        request.httpMethod = "POST"
        request.setValue(key, forHTTPHeaderField: "apikey")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try? JSONEncoder().encode(["p_call": id, "p_ticket": ticket])
        checkRing(id, request: request, expiry: expiry)
    }
    private func checkRing(_ id: UUID, request: URLRequest, expiry: Date) {
        guard calls[id] == expiry, !answered.contains(id), expiry > Date() else {
            releaseTime(id)
            return
        }
        URLSession.shared.dataTask(with: request) { [weak self] data, response, error in
            let stopped = error == nil && (response as? HTTPURLResponse)?.statusCode == 200
                && data.flatMap { try? JSONDecoder().decode(Bool.self, from: $0) } == false
            DispatchQueue.main.async {
                guard let self = self, self.calls[id] == expiry, !self.answered.contains(id) else { return }
                if stopped {
                    self.finish(id, reason: .remoteEnded)
                    return
                }
                DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in
                    self?.checkRing(id, request: request, expiry: expiry)
                }
            }
        }.resume()
    }
    func providerDidReset(_ provider: CXProvider) {
        let ids = Array(calls.keys)
#if canImport(LiveKit)
        for id in ids { stopVoice(id) }
#endif
        pending.values.forEach { $0.fail() }
        pending.removeAll(); calls.removeAll(); answered.removeAll()
        for id in ids { releaseTime(id); enqueue("end", id) }
        changed()
    }
    func provider(_ provider: CXProvider, perform action: CXAnswerCallAction) {
        let id = action.callUUID
        guard let expiry = calls[id], expiry > Date(), pending[id] == nil else { action.fail(); return }
        pending[id] = action
#if canImport(LiveKit)
        if !videoCalls.contains(id), AVAudioSession.sharedInstance().recordPermission == .granted,
           let session = VoiceSession.load() {
            beginVoice(id,session)
            return
        }
#endif
        enqueue("answer", id)
        // Do not keep an unanswered system action hanging if the WebView is suspended.
        DispatchQueue.main.asyncAfter(deadline: .now()+8) { [weak self] in
            guard let self = self, self.pending[id] != nil else { return }
            self.finish(id, reason: .failed)
        }
    }
    func resolveAnswer(_ id: UUID, allowed: Bool) -> Bool {
        guard let action = pending.removeValue(forKey: id), calls[id] != nil else { return false }
        if !allowed { action.fail(); finish(id, reason: .failed); return false }
        do {
            // CallKit controls activation.
            try AVAudioSession.sharedInstance().setCategory(.playAndRecord, mode: .voiceChat, options: [.allowBluetooth])
        } catch {
            action.fail(); finish(id, reason: .failed); return false
        }
        releaseTime(id)
        answered.insert(id)
        action.fulfill()
        changed()
        return true
    }
    func provider(_ provider: CXProvider, perform action: CXEndCallAction) {
        let id = action.callUUID
        pending.removeValue(forKey:id)?.fail()
        calls.removeValue(forKey:id)
        releaseTime(id)
        answered.remove(id)
#if canImport(LiveKit)
        if voice?.id == id {
            stopVoice(id)
            action.fulfill()
            changed()
            return
        }
        videoCalls.remove(id)
#endif
        enqueue("end", id)
        action.fulfill()
    }
    func provider(_ provider: CXProvider, perform action: CXSetMutedCallAction) {
#if canImport(LiveKit)
        if let current = voice, current.id == action.callUUID {
            current.muted = action.isMuted
            if !current.connected { action.fulfill(); return }
            Task { @MainActor in
                do {
                    try await current.room.localParticipant.setMicrophone(enabled:!action.isMuted)
                    action.fulfill()
                } catch { action.fail() }
            }
            return
        }
#endif
        if answered.contains(action.callUUID) {
            events.append(["kind":"mute", "callId":action.callUUID.uuidString.lowercased(), "muted":action.isMuted])
            changed(); action.fulfill()
        } else { action.fail() }
    }
    func provider(_ provider: CXProvider, timedOutPerforming action: CXAction) {
        if let answer = action as? CXAnswerCallAction { finish(answer.callUUID, reason: .failed) }
    }
    func finishWeb(_ id: UUID, reason: CXCallEndedReason) {
#if canImport(LiveKit)
        if voice?.id == id { return }
#endif
        finish(id,reason:reason)
    }
    func finish(_ id: UUID, reason: CXCallEndedReason) {
#if canImport(LiveKit)
        stopVoice(id)
#endif

        pending.removeValue(forKey:id)?.fail()
        if calls.removeValue(forKey:id) != nil { provider.reportCall(with:id, endedAt:Date(), reason:reason) }
        releaseTime(id)
        answered.remove(id)
        changed()
    }
    func provider(_ provider: CXProvider, didActivate audioSession: AVAudioSession) {
#if canImport(LiveKit)
        if let current = voice { activateVoice(current) }
#endif
        changed()
    }
    func provider(_ provider: CXProvider, didDeactivate audioSession: AVAudioSession) {
#if canImport(LiveKit)
        try? voice?.route(false)
#endif
        changed()
    }
}

@objc(KosololaCallKitPlugin)
public final class KosololaCallKitPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "KosololaCallKitPlugin"
    public let jsName = "KosololaCallKit"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "voiceSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "snapshot", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resolveAnswer", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "finish", returnType: CAPPluginReturnPromise)
    ]
    public override func load() { DispatchQueue.main.async { KosololaCallCoordinator.shared.attach(self) } }
    func signalChange() { notifyListeners("changed", data: [:]) }
    @objc func voiceSession(_ call: CAPPluginCall) {
#if canImport(LiveKit)
        DispatchQueue.main.async { KosololaCallCoordinator.shared.updateSession(call) }
#else
        call.resolve()
#endif
    }
    @objc func start(_ call: CAPPluginCall) { DispatchQueue.main.async { KosololaCallCoordinator.shared.start(); call.resolve() } }
    @objc func stop(_ call: CAPPluginCall) { DispatchQueue.main.async { KosololaCallCoordinator.shared.stop(); call.resolve() } }
    @objc func snapshot(_ call: CAPPluginCall) { DispatchQueue.main.async { call.resolve(KosololaCallCoordinator.shared.snapshot()) } }
    @objc func resolveAnswer(_ call: CAPPluginCall) {
        guard let id = call.getString("callId").flatMap(UUID.init(uuidString:)) else { call.reject("Invalid call"); return }
        DispatchQueue.main.async { call.resolve(["accepted": KosololaCallCoordinator.shared.resolveAnswer(id, allowed: call.getBool("allowed") ?? false)]) }
    }
    @objc func finish(_ call: CAPPluginCall) {
        guard let id = call.getString("callId").flatMap(UUID.init(uuidString:)) else { call.reject("Invalid call"); return }
        DispatchQueue.main.async { KosololaCallCoordinator.shared.finishWeb(id, reason: call.getBool("failed")==true ? .failed : .remoteEnded); call.resolve() }
    }
}

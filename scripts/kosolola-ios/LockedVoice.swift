import Security
import LiveKit

// Store only the current, expiring user access token. Never refresh a session in native code.
private struct VoiceSession: Codable {
    let user: String
    let access: String
    let expires: Double
    static var query: [String:Any] {
        [kSecClass as String:kSecClassGenericPassword,
         kSecAttrService as String:(Bundle.main.bundleIdentifier ?? "") + ".callkit",
         kSecAttrAccount as String:"current"]
    }
    static func clear() { SecItemDelete(query as CFDictionary) }
    static func load() -> Self? {
        var q = query
        q[kSecReturnData as String] = true
        var result: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &result) == errSecSuccess,
              let bytes = result as? Data,
              let value = try? JSONDecoder().decode(Self.self, from: bytes),
              value.expires > Date().timeIntervalSince1970 + 20 else { return nil }
        return value
    }
    func save() -> Bool {
        guard let bytes = try? JSONEncoder().encode(self) else { return false }
        var q = Self.query
        q[kSecValueData as String] = bytes
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        Self.clear()
        return SecItemAdd(q as CFDictionary, nil) == errSecSuccess
    }
    func request(_ path: String, _ method: String = "GET", _ body: [String:String]? = nil) async throws -> Data {
        guard let base = Bundle.main.object(forInfoDictionaryKey:"VoiceBaseURL") as? String,
              let url = URL(string:base + path), url.scheme == "https",
              let key = Bundle.main.object(forInfoDictionaryKey:"RingPublicKey") as? String
        else { throw URLError(.badURL) }
        var r = URLRequest(url:url, cachePolicy:.reloadIgnoringLocalCacheData, timeoutInterval:6)
        r.httpMethod = method
        r.setValue(key, forHTTPHeaderField:"apikey")
        r.setValue("Bearer " + access, forHTTPHeaderField:"Authorization")
        r.setValue("application/json", forHTTPHeaderField:"Content-Type")
        if method == "PATCH" { r.setValue("return=representation", forHTTPHeaderField:"Prefer") }
        if let body = body { r.httpBody = try JSONEncoder().encode(body) }
        let (data, response) = try await URLSession.shared.data(for:r)
        guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode)
        else { throw URLError(.badServerResponse) }
        return data
    }
}

private final class LockedVoice {
    let id: UUID
    let session: VoiceSession
    let room = LiveKit.Room()
    var claimed = false
    var stopped = false
    var connected = false
    var active = false
    var muted = false
    private var time: UIBackgroundTaskIdentifier = .invalid
    func beginSetup() {
        time = UIApplication.shared.beginBackgroundTask(withName:"KOSOLOLA voice setup") { [weak self] in
            self?.releaseSetup()
        }
    }
    func releaseSetup() {
        guard time != .invalid else { return }
        UIApplication.shared.endBackgroundTask(time)
        time = .invalid
    }
    var work: Task<Void,Never>?
    var identifier: String { id.uuidString.lowercased() }
    init(_ id: UUID, _ session: VoiceSession) { self.id = id; self.session = session }
    func check() throws {
        guard !stopped, !Task.isCancelled else { throw CancellationError() }
    }
    @MainActor func finishServer() async {
        guard claimed else { return }
        claimed = false
        _ = try? await session.request("/rest/v1/rpc/finish_direct_call","POST",
            ["p_call_id":identifier,"p_outcome":"completed"])
    }
    func stop() {
        guard !stopped else { return }
        stopped = true
        releaseSetup()
        if claimed { work?.cancel() }
        try? AudioManager.shared.setEngineAvailability(.none)
        Task { await self.room.disconnect() }
        Task { @MainActor in await self.finishServer() }
    }
    func route(_ enabled: Bool) throws {
        guard !stopped else { return }
        active = enabled
        try AudioManager.shared.setEngineAvailability(enabled ? .default : .none)
    }
    @MainActor func join() async throws {
        try check()
        guard active else { throw URLError(.cannotConnectToHost) }
        struct Grant: Decodable { let token: String; let url: String; let roomName: String }
        let base = "/rest/v1/"
        let call = "calls?id=eq." + identifier
        let participant = "call_participants?call_id=eq." + identifier + "&user_id=eq." + session.user
        let rows = try await session.request(base + participant + "&status=eq.ringing&select=id")
        guard try JSONDecoder().decode([[String:String]].self, from:rows).count == 1
        else { throw URLError(.userAuthenticationRequired) }
        try check()
        let result = try await session.request(base + "rpc/claim_direct_call","POST",["p_call_id":identifier])
        guard try JSONDecoder().decode(Bool.self, from:result) else { throw URLError(.cancelled) }
        claimed = true
        if stopped { Task { await self.finishServer() }; throw CancellationError() }
        try check()
        let name = "call-" + identifier
        let raw = try await session.request("/functions/v1/generate-livekit-token","POST",
            ["roomName":name,"participantName":"KOSOLOLA","participantIdentity":session.user])
        let grant = try JSONDecoder().decode(Grant.self, from:raw)
        guard grant.roomName == name, URL(string:grant.url)?.scheme == "wss" else { throw URLError(.badURL) }
        try check()
        try await room.connect(url:grant.url,token:grant.token)
        if stopped { await room.disconnect(); throw CancellationError() }
        try check()
        guard active else { throw URLError(.cannotConnectToHost) }
        let initialMute = muted
        try await room.localParticipant.setMicrophone(enabled:!initialMute)
        try check()
        let now = ISO8601DateFormatter().string(from:Date())
        let accepted = try await session.request(base + call + "&status=eq.connecting&select=id","PATCH",
            ["status":"ongoing","started_at":now])
        guard try JSONDecoder().decode([[String:String]].self, from:accepted).count == 1 else { throw URLError(.cancelled) }
        try check()
        let joined = try await session.request(base + participant + "&status=in.(ringing,connected)&select=id","PATCH",
            ["status":"connected","joined_at":now])
        guard try JSONDecoder().decode([[String:String]].self, from:joined).count == 1 else { throw URLError(.cancelled) }
        try check()
        connected = true
        releaseSetup()
        if muted != initialMute {
            try await room.localParticipant.setMicrophone(enabled:!muted)
        }
        var misses = 0
        while !stopped {
            try await Task.sleep(nanoseconds:2_000_000_000)
            try check()
            if room.connectionState == .disconnected { return }
            if room.remoteParticipants.isEmpty { misses += 1 } else { misses = 0 }
            if misses >= 5 { return }
            if session.expires > Date().timeIntervalSince1970,
               let data = try? await session.request(base + call + "&select=status"),
               let row = try? JSONDecoder().decode([[String:String]].self, from:data).first,
               row["status"] != "ongoing" { return }
        }
    }
}

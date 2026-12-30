import CoreBluetooth

@objc(KosololaKumosiPlugin)
public final class KosololaKumosiPlugin: CAPPlugin, CAPBridgedPlugin, CBCentralManagerDelegate, CBPeripheralManagerDelegate, CBPeripheralDelegate {
    public let identifier = "KosololaKumosiPlugin"
    public let jsName = "KosololaKumosi"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "appInfo", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "connect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise)
    ]
    @objc func appInfo(_ call: CAPPluginCall) {
        let info = Bundle.main.infoDictionary ?? [:]
        call.resolve([
            "name": info["CFBundleDisplayName"] as? String ?? "KOSOLOLA",
            "version": info["CFBundleShortVersionString"] as? String ?? "",
            "build": info["CFBundleVersion"] as? String ?? ""
        ])
    }
    private let serviceID = CBUUID(string: "b07f4270-4df5-478a-9616-8ba38ac46e21")
    private let valueID = CBUUID(string: "b07f4271-4df5-478a-9616-8ba38ac46e21")
    private var central: CBCentralManager?
    private var peripheral: CBPeripheralManager?
    private var peers: [String: CBPeripheral] = [:]
    private var selected: CBPeripheral?
    private var payload: Data?
    private var mode: String?
    private var runID: String?
    private var scanReady = false
    private var hostReady = false
    private var announcedReady = false
    private var timer: Timer?
    private var connectionTimer: Timer?
    private var backgroundObserver: NSObjectProtocol?
    public override func load() {
        backgroundObserver = NotificationCenter.default.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in self?.stopInBackground() }
    }
    deinit { if let observer = backgroundObserver { NotificationCenter.default.removeObserver(observer) } }
    private func event(_ data: [String: Any]) {
        var tagged = data
        if let runID = runID { tagged["runId"] = runID }
        notifyListeners("nearby", data: tagged)
    }
    private func stopInBackground() {
        guard mode != nil else { return }
        finish()
        event(["kind": "state", "state": "stopped"])
    }
    private func maybeReady() {
        guard !announcedReady, let mode = mode,
              (mode == "host" || scanReady), (mode == "scan" || hostReady) else { return }
        announcedReady = true
        event(["kind": "state", "state": "ready"])
    }
    private func endRead() {
        connectionTimer?.invalidate(); connectionTimer = nil
        let device = selected; selected = nil
        device?.delegate = nil
        if let device = device { central?.cancelPeripheralConnection(device) }
        // Resume discovery without withdrawing the peripheral service or token.
        if central?.state == .poweredOn { central?.scanForPeripherals(withServices: [serviceID]) }
    }
    private func finish() {
        timer?.invalidate(); timer = nil; connectionTimer?.invalidate(); connectionTimer = nil
        central?.stopScan(); if let selected = selected { central?.cancelPeripheralConnection(selected) }
        central?.delegate = nil; central = nil; selected?.delegate = nil; selected = nil; peers.removeAll()
        peripheral?.stopAdvertising(); peripheral?.removeAllServices(); peripheral?.delegate = nil; peripheral = nil; payload = nil; mode = nil; scanReady = false; hostReady = false; announcedReady = false
    }
    private func fail() { finish(); event(["kind": "error"]) }
    @objc func stop(_ call: CAPPluginCall) { DispatchQueue.main.async { self.finish(); call.resolve() } }
    @objc func start(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.finish()
            guard let mode = call.getString("mode"), ["host", "scan", "auto"].contains(mode) else { call.reject("Invalid mode"); return }
            self.runID = call.getString("runId")
            self.mode = mode
            if mode != "scan" {
                guard let raw = call.getString("token"), raw.count == 36, let id = UUID(uuidString: raw) else { self.finish(); call.reject("Invalid card"); return }
                var bytes = id.uuid
                self.payload = withUnsafeBytes(of: &bytes) { Data($0) }
                self.peripheral = CBPeripheralManager(delegate: self, queue: .main)
            }
            if mode != "host" { self.central = CBCentralManager(delegate: self, queue: .main) }
            self.timer = Timer.scheduledTimer(withTimeInterval: 120, repeats: false) { [weak self] _ in
                self?.finish(); self?.event(["kind": "state", "state": "stopped"])
            }
            call.resolve()
        }
    }
    public func peripheralManagerDidUpdateState(_ manager: CBPeripheralManager) {
        guard manager === peripheral else { return }
        if manager.state == .unknown || manager.state == .resetting { return }
        guard manager.state == .poweredOn else { fail(); return }
        let service = CBMutableService(type: serviceID, primary: true)
        service.characteristics = [CBMutableCharacteristic(type: valueID, properties: .read, value: nil, permissions: .readable)]
        manager.add(service)
    }
    public func peripheralManager(_ manager: CBPeripheralManager, didAdd service: CBService, error: Error?) {
        guard manager === peripheral else { return }
        guard error == nil else { fail(); return }
        manager.startAdvertising([CBAdvertisementDataServiceUUIDsKey: [serviceID]])
    }
    public func peripheralManagerDidStartAdvertising(_ manager: CBPeripheralManager, error: Error?) {
        guard manager === peripheral else { return }
        if error != nil { fail() } else { hostReady = true; maybeReady() }
    }
    public func peripheralManager(_ manager: CBPeripheralManager, didReceiveRead request: CBATTRequest) {
        guard manager === peripheral, request.characteristic.uuid == valueID, let data = payload else { manager.respond(to: request, withResult: .readNotPermitted); return }
        guard request.offset <= data.count else { manager.respond(to: request, withResult: .invalidOffset); return }
        request.value = data.subdata(in: request.offset..<data.count)
        manager.respond(to: request, withResult: .success)
    }
    public func centralManagerDidUpdateState(_ manager: CBCentralManager) {
        guard manager === central else { return }
        if manager.state == .unknown || manager.state == .resetting { return }
        guard manager.state == .poweredOn else { fail(); return }
        manager.scanForPeripherals(withServices: [serviceID])
        scanReady = true; maybeReady()
    }
    public func centralManager(_ manager: CBCentralManager, didDiscover device: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
        guard manager === central, peers.count < 20 else { return }
        let id = device.identifier.uuidString
        guard peers[id] == nil else { return }
        peers[id] = device; event(["kind": "found", "id": id])
    }
    @objc func connect(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let id = call.getString("id"), let device = self.peers[id], let manager = self.central, self.announcedReady, self.selected == nil else { call.reject("Device unavailable"); return }
            self.selected = device; device.delegate = self; manager.stopScan(); manager.connect(device)
            self.connectionTimer = Timer.scheduledTimer(withTimeInterval: 15, repeats: false) { [weak self] _ in self?.fail() }
            call.resolve()
        }
    }
    public func centralManager(_ manager: CBCentralManager, didConnect device: CBPeripheral) {
        guard manager === central, device === selected else { return }
        device.discoverServices([serviceID])
    }
    public func centralManager(_ manager: CBCentralManager, didFailToConnect device: CBPeripheral, error: Error?) { if manager === central && device === selected { fail() } }
    public func centralManager(_ manager: CBCentralManager, didDisconnectPeripheral device: CBPeripheral, error: Error?) { if manager === central && device === selected { fail() } }
    public func peripheral(_ device: CBPeripheral, didDiscoverServices error: Error?) {
        guard device === selected else { return }
        guard error == nil, let service = device.services?.first(where: { $0.uuid == serviceID }) else { fail(); return }
        device.discoverCharacteristics([valueID], for: service)
    }
    public func peripheral(_ device: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        guard device === selected else { return }
        guard error == nil, let characteristic = service.characteristics?.first(where: { $0.uuid == valueID }) else { fail(); return }
        device.readValue(for: characteristic)
    }
    public func peripheral(_ device: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        guard device === selected, characteristic.uuid == valueID else { return }
        guard error == nil, let data = characteristic.value, data.count == 16 else { fail(); return }
        let b = [UInt8](data)
        let uuid = UUID(uuid: (b[0],b[1],b[2],b[3],b[4],b[5],b[6],b[7],b[8],b[9],b[10],b[11],b[12],b[13],b[14],b[15]))
        if mode == "auto" { endRead() } else { finish() }; event(["kind": "token", "token": uuid.uuidString.lowercased()])
    }
}


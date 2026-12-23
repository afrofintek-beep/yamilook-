// Included only in the generated KOSOLOLA target.
import CoreNFC

@objc(KosololaNFCPlugin)
public final class KosololaNFCPlugin: CAPPlugin, CAPBridgedPlugin, NFCNDEFReaderSessionDelegate {
    public let identifier = "KosololaNFCPlugin"
    public let jsName = "KosololaNFC"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "write", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise)
    ]
    private var session: NFCNDEFReaderSession?
    private var pending: CAPPluginCall?
    private var target: URL?
    @objc func available(_ call: CAPPluginCall) { call.resolve(["available": NFCNDEFReaderSession.readingAvailable]) }
    @objc func write(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.session == nil else { call.reject("NFC busy"); return }
            guard NFCNDEFReaderSession.readingAvailable else { call.reject("NFC unavailable"); return }
            guard let raw = call.getString("url"),
                  raw.range(of: "^https://www\\.kosolola\\.com/papos-app/profile\\?card=[a-fA-F0-9]{8}-(?:[a-fA-F0-9]{4}-){3}[a-fA-F0-9]{12}$", options: .regularExpression) != nil,
                  let url = URL(string: raw) else { call.reject("Invalid card URL"); return }
            self.pending = call
            self.target = url
            let reader = NFCNDEFReaderSession(delegate: self, queue: .main, invalidateAfterFirstRead: false)
            self.session = reader
            reader.alertMessage = "Aproxime uma etiqueta NFC vazia para gravar o seu cartão KOSOLOLA."
            reader.begin()
        }
    }
    @objc func cancel(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let reader = self.session { self.fail(reader, "Operação cancelada.") }
            call.resolve()
        }
    }
    private func fail(_ reader: NFCNDEFReaderSession, _ message: String) {
        guard session === reader else { return }
        let call = pending
        pending = nil; session = nil; target = nil
        reader.invalidate(errorMessage: message)
        call?.reject(message)
    }
    public func readerSession(_ session: NFCNDEFReaderSession, didInvalidateWithError error: Error) {
        guard self.session === session else { return }
        let call = pending
        pending = nil; self.session = nil; target = nil
        call?.reject("NFC interrompido. Verifique a etiqueta antes de repetir.")
    }
    public func readerSession(_ session: NFCNDEFReaderSession, didDetectNDEFs messages: [NFCNDEFMessage]) {}
    public func readerSession(_ reader: NFCNDEFReaderSession, didDetect tags: [NFCNDEFTag]) {
        guard session === reader, let url = target else { return }
        guard tags.count == 1 else { fail(reader, "Aproxime apenas uma etiqueta."); return }
        let tag = tags[0]
        guard let payload = NFCNDEFPayload.wellKnownTypeURIPayload(url: url) else { fail(reader, "Ligação inválida."); return }
        let message = NFCNDEFMessage(records: [payload])
        reader.connect(to: tag) { error in
            guard self.session === reader else { return }
            guard error == nil else { self.fail(reader, "Não foi possível ligar à etiqueta."); return }
            tag.queryNDEFStatus { status, capacity, error in
                guard self.session === reader else { return }
                guard error == nil, status == .readWrite, capacity >= message.length else {
                    self.fail(reader, "Etiqueta incompatível, bloqueada ou sem espaço."); return
                }
                tag.readNDEF { existing, error in
                    guard self.session === reader else { return }
                    // Refuse unknown or occupied contents. Use an NDEF-formatted empty tag.
                    let emptyTag = (error as? NFCReaderError)?.code == .ndefReaderSessionErrorZeroLengthMessage
                    let emptyMessage = error == nil && existing != nil && existing!.records.allSatisfy { $0.typeNameFormat == .empty }
                    guard emptyTag || emptyMessage else {
                        self.fail(reader, "Use uma etiqueta NDEF vazia."); return
                    }
                    tag.writeNDEF(message) { error in
                        guard self.session === reader else { return }
                        guard error == nil else { self.fail(reader, "Gravação não confirmada. Leia a etiqueta."); return }
                        tag.readNDEF { result, error in
                            guard self.session === reader else { return }
                            guard error == nil, result?.records.count == 1,
                                  result?.records.first?.wellKnownTypeURIPayload() == url else {
                                self.fail(reader, "Verificação falhou. Leia a etiqueta antes de repetir."); return
                            }
                            let call = self.pending
                            self.pending = nil; self.session = nil; self.target = nil
                            reader.alertMessage = "Cartão gravado e verificado."
                            reader.invalidate()
                            call?.resolve(["verified": true])
                        }
                    }
                }
            }
        }
    }
}

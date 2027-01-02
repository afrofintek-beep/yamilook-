import SwiftUI
import ReplayKit

@main
struct OnjangoCapturePilot: App {
    var body: some Scene {
        WindowGroup {
            VStack(spacing: 24) {
                Text("ONJANGO · Ensaio ReplayKit").font(.headline)
                Text("Ensaio local de captura. Nenhuma imagem ou som é transmitido ou guardado.")
                    .multilineTextAlignment(.center)
                BroadcastPicker().frame(width: 64, height: 64)
                Text("Usa o controlo do sistema para iniciar ou parar a captura.")
                    .font(.footnote)
            }.padding()
        }
    }
}

struct BroadcastPicker: UIViewRepresentable {
    func makeUIView(context: Context) -> RPSystemBroadcastPickerView {
        let picker = RPSystemBroadcastPickerView(frame: .zero)
        picker.preferredExtension = "com.yamilook.onjango.capturepilot.broadcast"
        picker.showsMicrophoneButton = false
        return picker
    }
    func updateUIView(_ uiView: RPSystemBroadcastPickerView, context: Context) {}
}

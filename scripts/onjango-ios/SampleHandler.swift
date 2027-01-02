import Foundation
import ReplayKit
import CoreMedia
import CoreVideo

// Isolated capture probe. Not embedded in the production app.
// No network, storage, microphone processing or credentials.
final class SampleHandler: RPBroadcastSampleHandler {
    private let lock = NSLock()
    private var running = false
    private var paused = false
    private var frames = 0
    private var dimensions = CGSize.zero

    override func broadcastStarted(withSetupInfo setupInfo: [String : NSObject]?) {
        lock.lock()
        defer { lock.unlock() }
        running = true
        paused = false
        frames = 0
        dimensions = .zero
    }

    override func broadcastPaused() {
        lock.lock()
        defer { lock.unlock() }
        paused = true
    }

    override func broadcastResumed() {
        lock.lock()
        defer { lock.unlock() }
        if running { paused = false }
    }

    override func broadcastFinished() {
        lock.lock()
        defer { lock.unlock() }
        running = false
        paused = false
        frames = 0
        dimensions = .zero
    }

    override func processSampleBuffer(_ sampleBuffer: CMSampleBuffer, with sampleBufferType: RPSampleBufferType) {
        guard sampleBufferType == .video, CMSampleBufferDataIsReady(sampleBuffer),
              let pixels = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
        lock.lock()
        defer { lock.unlock() }
        guard running, !paused else { return }
        dimensions = CGSize(width: CGFloat(CVPixelBufferGetWidth(pixels)), height: CGFloat(CVPixelBufferGetHeight(pixels)))
        frames = min(frames + 1, 1_000_000)
        // Intentionally discard the sample. A reviewed transport is required
        // before forwarding any pixels outside this extension.
    }
}

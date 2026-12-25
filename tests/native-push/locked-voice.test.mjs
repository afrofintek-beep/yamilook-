import test from 'node:test';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

test('native voice requires activation and an exclusive claim before capturing', {skip:process.platform!=='darwin'},()=>{
  const dir=mkdtempSync(join(tmpdir(),'voice-'));
  const code=readFileSync('scripts/kosolola-ios/LockedVoice.swift','utf8');
  const voice=code.slice(code.indexOf('private final class LockedVoice'));
  const stub=`
import Foundation
enum UIBackgroundTaskIdentifier { case invalid }
struct UIApplication {
    static let shared = Self()
    func beginBackgroundTask(withName:String, expirationHandler: ()->Void)->UIBackgroundTaskIdentifier { .invalid }
    func endBackgroundTask(_ t:UIBackgroundTaskIdentifier) {}
}
struct AudioManager {
    static let shared = Self()
    enum Mode { case none, \`default\` }
    func setEngineAvailability(_ value:Mode) throws {}
}
enum LiveKit {
    final class Room {
        enum State { case disconnected }
        let connectionState = State.disconnected
        let remoteParticipants = [String]()
        var localParticipant: Room { self }
        var captures = [Bool]()
        func connect(url:String, token:String) async throws {}
        func disconnect() async {}
        func setMicrophone(enabled:Bool) async throws { captures.append(enabled) }
    }
}
final class VoiceSession {
    let user = UUID().uuidString
    let expires = Date().timeIntervalSince1970+100
    var claim = false
    var paths = [String]()
    func request(_ path:String,_ method:String="GET",_ body:[String:String]?=nil) async throws -> Data {
        paths.append(path)
        if path.hasSuffix("claim_direct_call") { return Data(String(claim).utf8) }
        if path.hasSuffix("generate-livekit-token") {
            return try JSONEncoder().encode(["roomName":body!["roomName"]!, "token":"mock", "url":"wss://example.invalid"])
        }
        return Data("[{}]".utf8)
    }
}
`;
  const run=`
@main struct Check {
    @MainActor static func main() async throws {
        let s = VoiceSession()
        let v = LockedVoice(UUID(),s)
        do { try await v.join(); fatalError("no activation") } catch {}
        precondition(s.paths.isEmpty)
        try v.route(true)
        do { try await v.join(); fatalError("duplicate claim") } catch {}
        precondition(v.room.captures.isEmpty && !v.claimed)
        s.claim = true
        v.muted = true
        try await v.join()
        precondition(v.connected && v.room.captures == [false])
        v.stop()
        try v.route(true)
        do { try await v.join(); fatalError("cancelled") } catch {}
        precondition(v.room.captures.count == 1)
    }
}
`;
  try {
    const file=join(dir,'Check.swift'), bin=join(dir,'Check');
    writeFileSync(file,stub+voice+run);
    execFileSync('swiftc',['-parse-as-library',file,'-o',bin],{stdio:'inherit'});
    execFileSync(bin,[],{stdio:'inherit',timeout:15000});
  } finally {rmSync(dir,{recursive:true,force:true});}
});

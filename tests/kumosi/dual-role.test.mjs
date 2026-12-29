import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(p,'utf8');
test('both native roles start independently and readiness waits for both',()=>{
 const android=read('android/app/src/main/java/com/yamilook/app/KumosiPlugin.java');
 const ios=read('scripts/kosolola-ios/KumosiBridge.swift');
 assert.match(android,/if\(dual \|\| "host"/);
 assert.match(android,/if\(dual \|\| "scan"/);
 assert.match(android,/scanReady && hostReady/);
 assert.match(ios,/mode == "host" \|\| self.dual/);
 assert.match(ios,/mode == "scan" \|\| self.dual/);
 assert.match(ios,/scanReady && hostReady/);
});
test('pilot-only UI retains server checks and explicit request',()=>{
 const ui=read('src/features/kumosi/Kumosi.tsx');
 assert.match(ui,/VITE_KUMOSI_PILOT === '1'/);
 assert.match(ui,/await exchange\('check'\)/);
 assert.match(ui,/await exchange\('host', selectedCard.token\)/);
 assert.match(ui,/if \(!auto.current\) await stop/);
 assert.match(ui,/await exchange\('request', peer.token\)/);
 assert.match(ui,/acceptFriendRequest\(r.id\)/);
 assert.match(ui,/120000/);
});

# ONJANGO STUDIO LIVE — integration contract

Existing PALCO (src/hooks/live/useLiveRoom.tsx and src/components/live/StartLiveSheet.tsx) starts a separate LiveKit live session with local camera/mic tracks. Do not invoke it with the private MOKUBICO room or reuse participant tokens. The current rehearsal panel is local only.

## Required bridge
- Separate audience room and server-authorized broadcast session. Default invite-only; public requires explicit confirmation and separate consent of every contributor. Verify authenticated host, session and membership on server. No audience access to production room.
- Publish only composed program video and authorized mixed audio through a dedicated publisher. No individual camera, private chat, teleprompter or screen UI. Do not reopen microphone/camera or stop shared tracks. Keep local recorder independent of network and publisher lifecycle.
- Viewer tokens subscribe only, no camera/mic/data publishing. Questions via authenticated, rate-limited moderation endpoint with audience ACL, approval queue and explicit delivery to host. No raw chat in program.
- Broadcast starts only after remote return and audio are verified. On consent withdrawal, roster change, token expiry or reconnect, stop outbound tracks and close audience session server-side; require fresh authorization. Verify closure, never report success solely from local UI.
- Captions require separate authorization and verified PT-AO timing; translations and dubbing need review. No automatic publication of recordings.

## Release gates
Isolated staging only: three contributors, one director, two audience accounts and one unauthorized account. Verify denied joins, no individual tracks, no backstage leakage, no unauthorized questions, no token reuse, consent withdrawal, stop/reconnect, audio/video return and recording recovery. Run 10/30/60/120 minute tests on iOS, Android and Web; monitor CPU, bandwidth, audio sync, file integrity and costs. No production flag until security and physical tests pass.

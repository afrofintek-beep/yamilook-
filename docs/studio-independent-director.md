# Independent director — implementation contract (not active)
The host remains the recording owner and the only authority to start/stop, change consent, export or publish. An admitted participant may be explicitly nominated as director, without sharing credentials. Camera and mic off by default for that role, but membership and consent rules still apply. Do not add hidden participants or bypass roster changes.

## Server authorization
Create a session-scoped grant tied to authenticated host, room, recording/session ID, admitted director identity, expiry and revocation. Verify room ownership and membership on every grant and command; no client-supplied role trusted. Only composition commands allowed (layout, focus, apply); reject unknown fields, arbitrary media IDs, replay, stale revisions, expired grants, and commands from other rooms. Host can revoke immediately; on disconnection/reconnect fail closed and retain last valid program. Rate limit and audit grant/revoke/apply, not media. No remote recording start, stop, export, AI or publication.

## Transport and integration
Evaluate existing LiveKit authenticated data channels with verified sender identity and server-authorized grant; host applies validated commands to existing composition ref. Preview must use consent-scoped tracks; no new recording stream or cross-origin token copying. ONJANGO uses explicit authentication and a short-lived scoped join grant after review of current pilot architecture. No new storage or public deployment until authorized.

## Acceptance
Host and director plus three guests, two iPhones, Redmi and Web; test grant, denial, revoke, replay, disconnect, malicious source IDs, room mismatch, camera off, consent withdrawal, host departure and unchanged simple mode. Validate 30-minute recording with uninterrupted audio and recoverable original. Independent director remains pending until server enforcement and end-to-end tests pass. Editorial overlays are optional, title entered by host, display names only (no account IDs, no inferred job titles); explicit confirmation of names before recording. Official ONJANGO logo and participant-approved roles, intros/outros pending.

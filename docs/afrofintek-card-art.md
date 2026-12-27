# AFROFINTEK CARD artwork in KOSOLOLA and KUMOSI

`src/features/afro-card` draws the approved "Assinatura Digital" direction for the three card types
held by the server (`personal`, `business`, `institution`). The same vector component is used in:

- the owner's profile (front always visible; back, QR, NFC writing and export under KOSOLOLA TAP);
- KUMOSI, for the selected card while hosting and for the person found.

The pattern is a new mirror curve inspired by the sona of eastern Angola, computed in `geometry.ts`.
Column and row counts are coprime, so each figure is one closed line. Review by a holder of that
tradition is recommended before launch.

## Behaviour that did not change

No migration, RPC, Bluetooth, permission or token change. The QR and the NFC tag still carry the same
revocable HTTPS card link. During KUMOSI hosting only the 120-second session token is broadcast.
`kumosi_exchange` returns the holder, not the card type, so the art for a person found states no type.
Business and institution cards show no role or organisation because the server does not store or verify them.

## Print export

Export produces two SVG files, front (1) and back (2): 91.6 x 59.98 mm including 3 mm bleed, RGB, outlined
Latin text. Names in other scripts stay as live text and need the font at the printer. `data-finish` marks
gold foil and spot varnish. The CMYK files with spot separations are produced outside the app.

The TAP mark is original artwork. The EMVCo contactless and NFC Forum N-Mark symbols need a licence and are
not used. Letterforms come from Sora (SIL Open Font License). The logo was redrawn from the official PNG and
should be replaced with the vector master when available. AFROFINTEK BLACK is not a server card type yet.

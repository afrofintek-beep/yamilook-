import { describe, it, expect } from 'vitest';
import { CAPTURE_TOPIC, CAPTURE_PACKET, isScreenshotReport } from './call-capture-protocol';
describe('capture report protocol', () => {
  it('accepts only the supported event and topic', () => {
    expect(isScreenshotReport(CAPTURE_PACKET, CAPTURE_TOPIC)).toBe(true);
    expect(isScreenshotReport(CAPTURE_PACKET, 'call-presence')).toBe(false);
    expect(isScreenshotReport(Uint8Array.of(1, 2), CAPTURE_TOPIC)).toBe(false);
    expect(isScreenshotReport(Uint8Array.of(1, 1, 1), CAPTURE_TOPIC)).toBe(false);
  });
});

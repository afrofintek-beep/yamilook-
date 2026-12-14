export const CAPTURE_TOPIC = 'call-capture-v1';
export const CAPTURE_PACKET = Uint8Array.of(1, 1);
export function isScreenshotReport(payload: Uint8Array, topic?: string): boolean {
  return topic === CAPTURE_TOPIC && payload.length === 2 && payload[0] === 1 && payload[1] === 1;
}

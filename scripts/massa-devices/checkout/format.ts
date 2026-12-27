// The payload is an opaque sandbox reference, never an instruction to pay or a URL.
const prefix = 'MASSA:TAP:AO:TEST:1:';
const valid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export function encodeTap(id: string) {
  if (typeof id !== 'string' || id.length !== 36 || !valid.test(id)) throw Error('Referência inválida.');
  return prefix + id;
}
export function decodeTap(data: string) {
  if (typeof data !== 'string' || !data.startsWith(prefix)) throw Error('Use o QR da cobrança MASSA TAP de teste.');
  const id = data.slice(prefix.length);
  if (encodeTap(id) !== data) throw Error('Referência inválida.');
  return id;
}

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { exportOriginal, type ExportTarget } from './export-original';

const blob = new Blob(['recording bytes'], { type: 'video/mp4;codecs=avc1' });
const name = 'MOKUBICO-123.mp4';

test('shares original file with normalized MIME and reports hand-off only', async () => {
  let count = 0;
  assert.equal(await exportOriginal(blob, name, { native: true, canShare: () => true, share: async data => {
    count++;
    assert.equal(data.files?.[0].name, name);
    assert.equal(data.files?.[0].type, 'video/mp4');
    assert.equal(await data.files?.[0].text(), await blob.text());
  } }), 'handed-off');
  assert.equal(count, 1);
});

test('cancellation never triggers a fallback download', async () => {
  let called = false;
  assert.equal(await exportOriginal(blob, name, { native: false, share: async () => {
    throw new DOMException('Cancelled', 'AbortError');
  }, download: () => { called = true; } }), 'cancelled');
  assert.equal(called, false);
});

test('native WebView without file sharing does not pretend a download was saved', async () => {
  let called = false;
  assert.equal(await exportOriginal(blob, name, { native: true, canShare: () => false,
    share: async () => { called = true; }, download: () => { called = true; } }), 'unsupported');
  assert.equal(called, false);
});

test('browser can request download without claiming completion', async () => {
  let file: File | undefined;
  assert.equal(await exportOriginal(blob, name, { native: false, download: f => { file = f; } }), 'requested');
  assert.equal(await file?.text(), await blob.text());
});

function picker(copy: File, fail = false): ExportTarget {
  return { native: false, pick: async ({ suggestedName }) => {
    assert.equal(suggestedName, name);
    return {
      createWritable: async () => ({
        write: async data => { assert.equal(await data.text(), await blob.text()); if (fail) throw Error('disk full'); },
        close: async () => {},
        abort: async () => {},
      }),
      getFile: async () => copy,
    };
  }};
}

test('only reports saved when the selected file can be read with matching size', async () => {
  assert.equal(await exportOriginal(blob, name, picker(new File([blob], name))), 'saved');
  assert.equal(await exportOriginal(blob, name, picker(new File(['truncated'], name))), 'failed');
  assert.equal(await exportOriginal(blob, name, picker(new File([blob], name), true)), 'failed');
});

test('empty data is never exported', async () => {
  assert.equal(await exportOriginal(new Blob(), name, { native: false, download: () => { throw Error('unexpected'); } }), 'empty');
});

test('browser alternative bypasses failed system share on a fresh user action', async () => {
  let download = false;
  const target = { native: false, share: async () => { throw Error('share failed'); }, download: () => { download = true; } };
  assert.equal(await exportOriginal(blob, name, target), 'failed');
  assert.equal(download, false);
  assert.equal(await exportOriginal(blob, name, target, true), 'requested');
  assert.equal(download, true);
});

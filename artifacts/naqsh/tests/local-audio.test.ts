import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveLocalRecording } from '../src/lib/local-audio';

async function pendingSave() {
  const request: any = {};
  const transaction: any = { objectStore: () => ({ put: () => request }) };
  const open: any = { result: { transaction: () => transaction, close() {} } };
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: { open: () => {
    queueMicrotask(() => open.onsuccess());
    return open;
  } } });
  let settled = false;
  const promise = saveLocalRecording('isolated-test', new Blob(['fixture']), 'fixture.wav');
  void promise.then(() => { settled = true; }, () => {});
  await new Promise((resolve) => setTimeout(resolve, 0));
  request.result = 'isolated-test';
  request.onsuccess();
  await Promise.resolve();
  return { transaction, promise, settled: () => settled };
}

test('recording save waits for the transaction commit, not just the write request', async () => {
  const save = await pendingSave();
  assert.equal(save.settled(), false);
  save.transaction.oncomplete();
  assert.equal(await save.promise, 'isolated-test');
  assert.equal(save.settled(), true);
});

test('an aborted recording replacement is rejected even after a successful write request', async () => {
  const save = await pendingSave();
  save.transaction.onabort();
  await assert.rejects(save.promise, /لم يكتمل حفظ التسجيل/);
  assert.equal(save.settled(), false);
});

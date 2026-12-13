import assert from 'node:assert/strict';
import test from 'node:test';
import { persistUploadedImage } from '../src/lib/imagePersistence.ts';

test('successful persistence keeps the uploaded image', async () => {
  const calls: string[] = [];
  const result = await persistUploadedImage(
    async () => { calls.push('upload'); return 'image-url'; },
    async (url) => { calls.push(url); return 'layer-id'; },
    async () => { calls.push('rollback'); },
  );
  assert.equal(result, 'layer-id');
  assert.deepEqual(calls, ['upload', 'image-url']);
});

test('an upload or URL retrieval failure rolls back the allocated object', async () => {
  const failure = new Error('download URL unavailable');
  const calls: string[] = [];
  await assert.rejects(persistUploadedImage(
    async () => { calls.push('upload'); throw failure; },
    async () => { calls.push('persist'); },
    async () => { calls.push('rollback'); },
  ), (error) => error === failure);
  assert.deepEqual(calls, ['upload', 'rollback']);
});

test('a persistence failure rolls back the uploaded object', async () => {
  const failure = new Error('Firestore denied the write');
  const calls: string[] = [];
  await assert.rejects(persistUploadedImage(
    async () => { calls.push('upload'); return 'image-url'; },
    async () => { calls.push('persist'); throw failure; },
    async () => { calls.push('rollback'); },
  ), (error) => error === failure);
  assert.deepEqual(calls, ['upload', 'persist', 'rollback']);
});

test('a failed rollback preserves both errors', async () => {
  const failure = new Error('save failed');
  const rollbackFailure = new Error('delete failed');
  await assert.rejects(persistUploadedImage(
    async () => { throw failure; },
    async () => { assert.fail('persistence must not run'); },
    async () => { throw rollbackFailure; },
  ), (error) => {
    assert.ok(error instanceof AggregateError);
    assert.deepEqual(error.errors, [failure, rollbackFailure]);
    return true;
  });
});

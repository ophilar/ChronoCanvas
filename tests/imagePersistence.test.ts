import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanupCommittedImages, persistUploadedImage } from '../src/lib/imagePersistence.ts';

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

test('successful or empty post-commit cleanup returns no warning', async () => {
  const calls: string[] = [];
  const remove = async (url: string) => { calls.push(url); };
  assert.equal(await cleanupCommittedImages([], remove, 'cleanup failed'), null);
  assert.equal(await cleanupCommittedImages(['old'], remove, 'cleanup failed'), null);
  assert.deepEqual(calls, ['old']);
});

test('post-commit cleanup attempts every image and returns all errors without rejecting', async () => {
  const first = new Error('permission denied');
  const second = new Error('network failure');
  const calls: string[] = [];
  const warning = await cleanupCommittedImages(['a', 'b', 'c'], (url) => {
    calls.push(url);
    if (url === 'a') throw first;
    if (url === 'b') return Promise.reject(second);
    return Promise.resolve();
  }, 'Artwork deleted, but cleanup failed.');
  assert.deepEqual(calls, ['a', 'b', 'c']);
  assert.ok(warning instanceof AggregateError);
  assert.equal(warning.message, 'Artwork deleted, but cleanup failed.');
  assert.deepEqual(warning.errors, [first, second]);
});

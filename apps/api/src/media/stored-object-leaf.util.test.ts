import { strict as assert } from 'node:assert';
import test from 'node:test';
import { storedObjectLeafFromResult } from './stored-object-leaf.util';

test('storedObjectLeafFromResult usa leaf da URL remota (R2/S3), não originalname', () => {
  const leaf = storedObjectLeafFromResult({
    url: 'https://account.r2.cloudflarestorage.com/arenasport/arena-demo/logo/a1b2c3d4.png',
    filename: 'specto.png',
  });
  assert.equal(leaf, 'a1b2c3d4.png');
});

test('storedObjectLeafFromResult usa leaf de /api/media/files/…', () => {
  assert.equal(
    storedObjectLeafFromResult({
      url: '/api/media/files/arena-demo/logo/xyz98765.webp',
      filename: 'Logo Empresa.webp',
    }),
    'xyz98765.webp',
  );
});

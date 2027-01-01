import assert from 'node:assert/strict';
import test from 'node:test';
import {
  sanitizeMarketSymbol,
  sanitizeSearchQuery,
  validateMarketAssetType,
} from '../server/marketData.ts';

test('validateMarketAssetType allows only sip and stock', () => {
  assert.equal(validateMarketAssetType('sip'), 'sip');
  assert.equal(validateMarketAssetType('stock'), 'stock');
  assert.equal(validateMarketAssetType('rd'), null);
  assert.equal(validateMarketAssetType('fd'), null);
  assert.equal(validateMarketAssetType(undefined), null);
});

test('sanitizeSearchQuery strips unsafe chars and clamps length', () => {
  assert.equal(sanitizeSearchQuery('  Parag   Parikh <script> '), 'Parag Parikh script');
  assert.equal(sanitizeSearchQuery('a'.repeat(100)).length, 64);
  assert.equal(sanitizeSearchQuery(123), '');
});

test('sanitizeMarketSymbol validates AMFI codes and stock tickers strictly', () => {
  assert.equal(sanitizeMarketSymbol('sip', '122639'), '122639');
  assert.equal(sanitizeMarketSymbol('sip', ' 120503 '), '120503');
  assert.equal(sanitizeMarketSymbol('sip', '12'), null);
  assert.equal(sanitizeMarketSymbol('sip', '122639/latest'), null);
  assert.equal(sanitizeMarketSymbol('sip', '../etc/passwd'), null);

  assert.equal(sanitizeMarketSymbol('stock', 'tcs.ns'), 'TCS.NS');
  assert.equal(sanitizeMarketSymbol('stock', 'RELIANCE.BO'), 'RELIANCE.BO');
  assert.equal(sanitizeMarketSymbol('stock', '^NSEI'), '^NSEI');
  assert.equal(sanitizeMarketSymbol('stock', 'BRK-B'), 'BRK-B');
  assert.equal(sanitizeMarketSymbol('stock', 'http://169.254.169.254'), null);
  assert.equal(sanitizeMarketSymbol('stock', 'TCS;rm -rf'), null);
});

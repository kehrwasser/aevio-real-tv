import { test } from 'node:test';
import assert from 'node:assert/strict';
import { channels, wrapChannel } from '../src/player/channels.ts';

test('channel catalog preserves the first four channels and contains public and private stations', () => {
  assert.deepEqual(channels.slice(0, 4).map(c => c.name), ['Das Erste', 'ZDF', 'ARTE', '3sat']);
  assert.equal(channels.filter(c => c.group === 'public').length, 18);
  assert.equal(channels.filter(c => c.group === 'private').length, 4);
  assert.equal(new Set(channels.map(c => c.name)).size, channels.length);
  assert.equal(new Set(channels.map(c => c.url)).size, channels.length);
  for (const channel of channels) {
    const url = new URL(channel.url);
    assert.equal(url.protocol, 'https:');
    assert.match(url.pathname, /\.m3u8$/);
    assert.equal(url.search, '');
  }
  assert.ok(!channels.some(c => /^(ONE|ARD.alpha|tagesschau24)$/i.test(c.name)));
});

test('channel navigation wraps in both directions across the entire catalog', () => {
  assert.equal(wrapChannel(-1), channels.length - 1);
  assert.equal(wrapChannel(channels.length), 0);
  assert.equal(wrapChannel(-channels.length - 1), channels.length - 1);
});

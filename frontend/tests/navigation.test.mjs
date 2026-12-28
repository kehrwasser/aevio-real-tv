import {test} from 'node:test';
import assert from 'node:assert/strict';
import {moveClip} from '../src/clips/navigation.ts';
test('Grid navigation exits first row upwards, respects row boundaries and incomplete final row', () => {
  assert.equal(moveClip(1,'ArrowUp',8),-1); assert.equal(moveClip(3,'ArrowLeft',8),3);
  assert.equal(moveClip(2,'ArrowRight',8),2); assert.equal(moveClip(5,'ArrowDown',8),7);
  assert.equal(moveClip(7,'ArrowDown',8),7); assert.equal(moveClip(0,'ArrowDown',0),-1);
});

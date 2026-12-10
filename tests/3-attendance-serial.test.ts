import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withSerialNumbers } from '../src/utils/attendance';

test('attendance rows get zero-based serial numbers, retaining order', () => {
  const rows = [{ roll: '12', name: 'A' }, { roll: '3', name: 'B' }, { roll: '40', name: 'C' }];
  const numbered = withSerialNumbers(rows);
  assert.deepEqual(numbered.map((row) => row.serialNo), [0, 1, 2]);
  assert.deepEqual(numbered.map((row) => row.roll), ['12', '3', '40']);
  assert.deepEqual(rows, [{ roll: '12', name: 'A' }, { roll: '3', name: 'B' }, { roll: '40', name: 'C' }]);
});

test('empty attendance rows return no serial numbers', () => {
  assert.deepEqual(withSerialNumbers([]), []);
});

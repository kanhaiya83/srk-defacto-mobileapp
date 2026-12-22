import { describe, expect, it } from 'vitest';

import { searchItems, sortByRecency, sortByValue } from './list-sort';

const ids = (rows: { _id: string }[]) => rows.map((r) => r._id).join('');

describe('sortByRecency', () => {
  it('orders by createdAt, not by the last edit', () => {
    const rows = [
      { _id: 'a', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-06-01T00:00:00Z' },
      { _id: 'b', createdAt: '2026-02-01T00:00:00Z' },
    ];
    expect(ids(sortByRecency(rows))).toBe('ba');
    expect(ids(sortByRecency(rows, 'oldest'))).toBe('ab');
  });
  it('falls back to the business date, then the entry number, then the id', () => {
    expect(ids(sortByRecency([{ _id: 'a', date: '2026-01-01' }, { _id: 'b', date: '2026-01-02' }]))).toBe('ba');
    expect(ids(sortByRecency([{ _id: 'a', entry_no: 'E-10' }, { _id: 'b', entry_no: 'E-9' }]))).toBe('ab');
    expect(ids(sortByRecency([{ _id: 'a' }, { _id: 'b' }]))).toBe('ba');
  });
});

describe('sortByValue', () => {
  it('compares digit runs as numbers', () => {
    const rows = [{ _id: 'a', n: 'GRN-10' }, { _id: 'b', n: 'GRN-2' }];
    expect(ids(sortByValue(rows, (r) => r.n, 'asc'))).toBe('ba');
  });
  it('keeps blanks last both ways', () => {
    const rows = [{ _id: 'a', n: null }, { _id: 'b', n: 2 }, { _id: 'c', n: 1 }];
    expect(ids(sortByValue(rows, (r) => r.n, 'asc'))).toBe('cba');
    expect(ids(sortByValue(rows, (r) => r.n, 'desc'))).toBe('bca');
  });
});

describe('searchItems', () => {
  it('needs every word, in any field', () => {
    const rows = [{ _id: 'a', x: 'Wheat', y: 'Sharma Traders' }, { _id: 'b', x: 'Wheat', y: 'Gupta' }];
    expect(ids([...searchItems(rows, 'wheat shar', (r) => [r.x, r.y])])).toBe('a');
    expect(searchItems(rows, '  ', (r) => [r.x])).toHaveLength(2);
  });
});

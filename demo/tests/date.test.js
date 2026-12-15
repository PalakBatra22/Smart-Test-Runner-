const {formatDate} = require('../src/format-date');
test('displays the ISO calendar date', () => {
  expect(formatDate(new Date('2026-01-02T08:00:00Z'))).toBe('2026-01-02');
});

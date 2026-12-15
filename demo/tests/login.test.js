const {isActive} = require('../src/session');
test('session expires exactly at the deadline', () => expect(isActive(100, 100)).toBe(false));

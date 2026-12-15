const {readFileSync} = require('node:fs');
const path = require('node:path');
const {canCheckout} = require('../src/checkout');
test('a customer with an active session can check out', () => {
  const cart = JSON.parse(readFileSync(path.join(__dirname, '../fixtures/cart.json')));
  expect(canCheckout(200, 100, cart.items)).toBe(true);
});

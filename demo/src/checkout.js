const {isActive} = require('./session');
exports.canCheckout = (expiresAt, now, items) => items > 0 && isActive(expiresAt, now);

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync, execFileSync} = require('node:child_process');
const assert = require('node:assert/strict');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'runner-benchmark-'));
const jest = require.resolve('jest/bin/jest');
const runner = path.join(__dirname, 'smart.cjs');
const changed = 'price-1.js';
const write = (file, contents) => fs.writeFileSync(path.join(root, file), contents);
const git = (...args) => execFileSync('git', args, {cwd: root});
const commands = {
  full: [jest, '--runInBand'],
  related: [jest, '--runInBand', '--findRelatedTests', changed],
  smart: [runner, '--mode', 'select']
};

function prepare() {
  fs.symlinkSync(path.resolve(__dirname, '../node_modules'), path.join(root, 'node_modules'), 'junction');
  write('.gitignore', 'node_modules\n');
  write('package.json', '{"private":true}');
  for (let price = 1; price <= 30; price++) {
    write('price-' + price + '.js', 'module.exports = quantity => quantity * ' + price + ';');
    write('price-' + price + '.test.js', `
const total = require('./price-${price}');
test.each([0, 1, 5, 10])('total for %i items', quantity => {
  expect(total(quantity)).toBe(quantity * ${price});
});
`);
  }
  git('init', '-q');
  git('add', '.');
  git('-c', 'user.name=Benchmark', '-c', 'user.email=benchmark@localhost',
    'commit', '-qm', 'Fixture baseline');
  write(changed, 'module.exports = quantity => quantity;');
}

function measure(name) {
  const start = performance.now();
  const result = spawnSync(process.execPath, commands[name], {
    cwd: root, encoding: 'utf8', env: {...process.env, FORCE_COLOR: '0', GITHUB_STEP_SUMMARY: ''}
  });
  const elapsed = Math.round(performance.now() - start);
  if (result.error) throw result.error;
  const output = result.stdout + result.stderr;
  assert.equal(result.status, 0, output);
  const count = name === 'full' ? 120 : 4;
  assert.match(output, new RegExp('Tests: +'+ count +' passed, '+ count +' total'), output);
  assert.match(output, /PASS .*price-1\.test\.js/, output);
  return elapsed;
}

try {
  prepare();
  const order = Object.keys(commands);
  const times = {full: [], related: [], smart: []};
  for (const name of order) measure(name);
  for (let round = 0; round < 3; round++) {
    for (const name of order) times[name].push(measure(name));
    order.push(order.shift());
  }
  for (const [name, samples] of Object.entries(times)) {
    const median = [...samples].sort((a, b) => a - b)[1];
    console.log(name, samples, 'median', median, 'ms');
  }
} finally {
  fs.rmSync(root, {recursive: true, force: true});
}

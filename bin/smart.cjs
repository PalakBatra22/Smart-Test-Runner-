#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {promisify} = require('node:util');
const {execFile, execFileSync, spawnSync} = require('node:child_process');
const {parseArgs} = require('node:util');
const {createRequire} = require('node:module');

function git(...args) {
  return execFileSync('git', args, {encoding: 'utf8', maxBuffer: 32 * 1024 * 1024});
}
function changedFiles(base, head) {
  // Disabling rename detection includes the old and new paths independently.
  const ancestor = git('merge-base', base, head || 'HEAD').trim();
  const args = ['diff', '--no-renames', '--name-only', '-z', ancestor];
  if (head) args.push(head);
  const tracked = git(...args, '--');
  const untracked = head ? '' : git('ls-files', '--others', '--exclude-standard', '-z');
  return [...new Set((tracked + untracked).split('\0').filter(Boolean))];
}

async function run() {
  const started = performance.now();
  const {values} = parseArgs({options: {
    base: {type: 'string', default: 'HEAD'}, head: {type: 'string'},
    mode: {type: 'string', default: 'observe'}, demo: {type: 'boolean'}
  }});
  if (!['observe', 'select'].includes(values.mode)) throw Error('Use --mode observe or select.');
  if (values.demo) process.chdir(path.resolve(__dirname, '..'));
  else process.chdir(git('rev-parse', '--show-toplevel').trim());
  const cwd = process.cwd();
  const jest = createRequire(path.join(cwd, 'package.json')).resolve('jest/bin/jest');
  const execute = promisify(execFile);
  async function list(...args) {
    const {stdout} = await execute(process.execPath, [jest, '--listTests', '--json', '--runInBand', ...args],
      {encoding: 'utf8', maxBuffer: 32 * 1024 * 1024});
    return JSON.parse(stdout).map(file => path.relative(cwd, file));
  }
  let files = [];
  try {
    files = values.demo ? ['demo/src/session.js'] : changedFiles(values.base, values.head);
  } catch {
    reasons.push('Git could not resolve the change range.');
  }
  // Overlap independent Jest scans, keeping at most two processes active.
  const firstSource = files.find(file => /\.[cm]?[jt]sx?$/.test(file) && fs.existsSync(file));
  const [all, firstRelated] = await Promise.all([
    list(),
    firstSource ? list('--findRelatedTests', '--', firstSource) : []
  ]);
  if (!all.length) throw Error('Jest discovered no test files.');
  const selected = new Map();
  const reasons = [];
  function add(test, reason) {
    if (!selected.has(test)) selected.set(test, []);
    selected.get(test).push(reason);
  }
  const config = 'smart-tests.json';
  const fixtures = fs.existsSync(config) ? JSON.parse(fs.readFileSync(config, 'utf8')).fixtures || {} : {};
  for (const file of files) {
    if (all.includes(file)) add(file, 'Test file changed');
    if (!fs.existsSync(file) || /(^|\/)(?:jest[.-]|setupTests\.|babel\.config|package(?:-lock)?\.json$)/.test(file)) {
      reasons.push('Deleted or shared configuration file: ' + file);
      continue;
    }
    if (Object.hasOwn(fixtures, file)) {
      const mapped = fixtures[file];
      if (!Array.isArray(mapped) || !mapped.length || mapped.some(test => !all.includes(test))) {
        reasons.push('Invalid fixture mapping: ' + file);
      } else for (const test of mapped) add(test, 'Configured fixture: ' + file);
      continue;
    }
    if (!/\.[cm]?[jt]sx?$/.test(file)) {
      reasons.push('Unmapped input: ' + file);
      continue;
    }
    const related = file === firstSource ? firstRelated : await list('--findRelatedTests', '--', file);
    if (!related.length && !all.includes(file)) reasons.push('No known test dependency: ' + file);
    for (const test of related) add(test, 'Jest dependency on ' + file);
  }
  if (reasons.length) for (const test of all) add(test, 'Full-suite fallback');
  const report = ['Smart Test Runner (' + values.mode + ')', 'Changed: ' + (files.join(', ') || '(none)'),
    'Selected ' + selected.size + '/' + all.length + ' test files', ...reasons];
  for (const [test, why] of selected) report.push(test + ' — ' + why.join(', '));
  function flush(status, results) {
    const elapsed = Math.round(performance.now() - started);
    const skipped = values.mode === 'select' ? all.length - selected.size : 0;
    const executed = results ? results.numPassedTests + results.numFailedTests :
      status === 'No tests selected' ? 0 : 'Unavailable';
    report.push(status + ' · ' + executed + ' cases executed · ' + elapsed + ' ms');
    console.log(report.join('\n'));
    if (!process.env.GITHUB_STEP_SUMMARY) return;

    const summary = [
      '## Smart Test Runner · ' + status, '',
      '| Mode | Total files | Selected | Skipped by runner | Cases executed | Elapsed |',
      '|---|---:|---:|---:|---:|---:|',
      '| ' + [values.mode, all.length, selected.size, skipped, executed, elapsed + ' ms'].join(' | ') + ' |'
    ];
    if (results) {
      summary.push('', 'Passed **' + results.numPassedTests + '** · Failed **' + results.numFailedTests + '**');
    }
    function section(title, rows) {
      if (!rows.length) return;
      const safe = rows.slice(0, 100).join('\n').slice(0, 16000)
        .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
      summary.push('', '### ' + title, '', '<pre>' + safe + '</pre>');
      if (rows.length > 100 || rows.join('\n').length > 16000) summary.push('Showing a partial list.');
    }
    section('Changed files', files);
    section('Full-suite fallback', reasons);
    const outcomes = new Map(results?.testResults.map(suite => [path.relative(cwd, suite.name), suite.status]));
    section('Selected files and reasons', Array.from(selected, ([file, why]) =>
      file + ' (' + (outcomes.get(file) || 'no result') + ') — ' + why.join(', ')));
    const remaining = all.filter(file => !selected.has(file));
    if (values.mode === 'select') section('Skipped files', remaining);
    else if (results) section('Outside selection · checked in observation mode',
      remaining.map(file => file + ' — ' + (outcomes.get(file) || 'no result')));
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary.join('\n') + '\n');
  }
  if (values.mode === 'select' && !selected.size) {
    flush('No tests selected');
    return;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'smart-jest-'));
  try {
    const result = path.join(dir, 'results.json');
    const args = [jest, '--runInBand', '--json', '--outputFile', result];
    if (values.mode === 'select') args.push('--runTestsByPath', '--', ...selected.keys());
    const child = spawnSync(process.execPath, args, {stdio: 'inherit'});
    if (child.error) throw child.error;
    const results = fs.existsSync(result) ? JSON.parse(fs.readFileSync(result)) : null;
    if (values.mode === 'observe' && results) {
      const suites = results.testResults;
      const missed = suites.filter(s => s.status === 'failed' && !selected.has(path.relative(cwd, s.name)));
      report.push('Full-suite check: ' + missed.length + ' failing test files outside selection.');
      for (const suite of missed) report.push('Missed: ' + path.relative(cwd, suite.name));
    }
    flush(child.status === 0 ? 'Passed' : 'Failed', results);
    process.exitCode = child.status ?? 1;
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
}
run().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});

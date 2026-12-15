# Smart Test Runner

Choose Jest test files for a GitHub pull request. The default observation mode prints a proposed selection, runs the entire suite, and lists failing files the selection would have missed.

## Try the demo

Use Node.js 22 or newer. From this directory run:

    npm ci
    npm run demo

The demo simulates a change to demo/src/session.js. The login test uses that module directly. Checkout uses it through demo/src/checkout.js. Jest identifies both tests, while the date-formatting test is unrelated. Observation mode still runs all three. To execute just the two selected tests:

    node bin/smart.cjs --demo --mode select

## Try your own changes

In a Git checkout, edit a demo source file and run:

    node bin/smart.cjs

Without arguments the tool compares staged, unstaged and untracked files against HEAD. An extracted ZIP has no Git history. To try real diffs in a fresh copy, initialize Git and commit the original files before editing. To compare commits:

    node bin/smart.cjs --base main --head HEAD --mode observe

For a fixture experiment, change demo/fixtures/cart.json to {"items":0}. The checkout test reads this file at runtime. smart-tests.json explicitly maps it to that test. Select mode should run the checkout test and return a failure. Restore the fixture after experimenting.

## GitHub Action

The included pull_request workflow runs the local composite action on the PR head with full Git history and read-only permissions. It installs dependencies, executes observation mode and writes the result to the Actions job summary. To use selective execution, set the action input mode to select. For a separate repository, reference this action by its published owner/repository and commit, after checkout and dependency installation.

## Scope

This first version supports a single Jest project at the repository root and selects whole test files. Selection uses Jest's static dependency analysis, with explicit fixture mappings. Unknown non-code inputs, missing paths, unresolved change ranges and source files without known tests trigger a full suite. Runtime dependencies can still be missed even when some tests match. Configure fixtures and evaluate observation results before enabling selection. A green observation run only establishes what happened on that commit.

The selection step starts a Jest discovery process per changed source file. Benchmark total elapsed time on your own suite before claiming speed savings.

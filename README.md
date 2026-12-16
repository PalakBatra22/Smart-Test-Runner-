# Smart Test Runner

Smart Test Runner helps JavaScript projects using Jest decide which test files to run for a pull request. It reads the Git changes, asks Jest which tests depend on changed source files, applies explicit rules for sample data, and explains its choices.

## How it works

```mermaid
flowchart TD
    A[Developer changes code] --> B[Git identifies changed files]
    B --> C[Smart Test Runner checks dependencies and fixture rules]
    C --> D[Selects relevant test files]
    D --> E{Which mode is enabled?}
    E -->|Observe| F[Run all tests and check for missed failures]
    E -->|Select| G[Run selected tests]
    F --> H[Report decisions and results]
    G --> H
```

In the shop demo, editing `session.js` affects login directly. It also affects checkout because checkout checks whether the customer has an active session. The date-formatting test is independent of that change.

| Mode | What Jest runs | What you learn |
|---|---|---|
| **Observe** (default) | The entire suite | Which tests were selected and whether any excluded test file failed |
| **Select** | The selected test files, or the full suite if a fallback applies | Whether the selected checks pass |

## What each file does

| Path | Job |
|---|---|
| `bin/smart.cjs` | Main Node.js program. Reads the Git diff, asks Jest for related test files, applies fixture rules, runs tests, and reports results. |
| `action.yml` | Defines the reusable GitHub Action and its base, head, and mode inputs. |
| `.github/workflows/test.yml` | Starts the Action on a pull request, checks out the code, installs dependencies, and supplies the PR commit IDs. |
| `smart-tests.json` | Maps the cart fixture to the checkout test, which loads that file while running. |
| `package.json` | Defines the npm commands, Jest dependency, and Jest configuration. |
| `package-lock.json` | Records exact package versions for reproducible installs. |
| `.gitignore` | Keeps the installed `node_modules` directory out of Git. |
| `README.md` | Explains the tool, project files, and commands. |
| `demo/src/session.js` | Checks whether the current time is before a session's expiry. |
| `demo/src/checkout.js` | Allows checkout when the session is active and the cart has items. |
| `demo/src/format-date.js` | Formats a date as an ISO calendar date. |
| `demo/tests/login.test.js` | Checks that a session expires exactly at its deadline. |
| `demo/tests/checkout.test.js` | Checks that a customer with an active session and a cart item can check out. |
| `demo/tests/date.test.js` | Checks the expected formatted date. |
| `demo/fixtures/cart.json` | Supplies sample cart data to the checkout test. |

## Run the demo

Use Node.js 22 or newer. From the project directory, run:

```bash
npm ci
npm run demo
```

`npm ci` installs Jest and its dependencies. `npm run demo` simulates a change to `session.js`. Expect **2 of 3 test files selected** and **3 test files run** because observation mode checks the selection against the full suite.

To run just the selected files:

```bash
node bin/smart.cjs --demo --mode select
```

## Try a real change

Start from a Git checkout with a commit. Change the comparison in `demo/src/session.js` from `<` to `<=`. Then run:

```bash
node bin/smart.cjs --mode select
```

The tool compares your local changes with `HEAD`. Expect login and checkout to be selected. Login should fail because the changed comparison keeps the session active at its expiry. Undo the edit after trying it.

To try the fixture rule, set `items` to `0` in `demo/fixtures/cart.json`. Run the same command. Expect only checkout to be selected and its test to fail. Undo the fixture edit afterward.

## Use it on GitHub

Open a pull request and look for **Smart Test Runner** under **Checks**. Its job summary shows the changed files, selected tests, and any full-suite fallback reasons. This repository uses selective execution. Set the mode input to observe to check selections against a full run.

To compare two commits locally, run `node bin/smart.cjs --base main --head HEAD --mode observe` with the tested commit checked out.

## Scope and limitations

The current version supports one Jest project at the repository root and selects whole test files. It uses Jest's static dependency analysis, which can miss connections created while the code runs. Explicit fixture mappings cover known cases. Deleted or unknown files, certain shared configuration changes, and unresolved Git ranges trigger a full-suite run.

Use observation mode to check for missed failures before relying on selection. Measure total CI time, including test discovery, on your own project before claiming speed savings.

## Compare execution times

Run `npm ci` and then `npm run benchmark`. The benchmark creates a temporary Git repository with 30 pricing modules and 120 test cases. It changes one module without changing its behaviour and checks that both selectors run its four cases. It removes the temporary repository afterwards.

Each method gets one warm-up and three timed runs in rotating order. Compare the median milliseconds for full Jest, Jest's built-in related tests and Smart Test Runner. Timing includes process startup, discovery and execution. Installation and fixture generation are excluded. The synthetic workload measures a narrow source change. Results depend on the machine and suite.

## Read the report

Open **Actions → Smart Test Runner → the run → Summary**. The table counts test files separately from individual cases. Elapsed time includes Git comparison, discovery and Jest execution. Checkout and installation happen before the timer starts. Each selected file shows its result and selection reason. Observation mode runs the full suite, so skipped files are zero even when selection is narrow.

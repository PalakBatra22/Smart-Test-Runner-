# Smart Test Runner

**Choose which Jest test files to run for a pull request, then see why each file was selected.** Smart Test Runner is a Node.js command-line tool and a reusable GitHub Action.

Imagine changing when a shopper’s login expires. The login test obviously matters. But checkout also checks the session before accepting an order. Running only tests named “login” could miss a broken checkout. Running every test would also check unrelated features such as date formatting.

This project uses Git to identify the change, Jest to trace dependencies, and explicit rules for files read at runtime. In the demo, that gives us **two relevant test files out of three**.

[Try the demo](#quick-start) · [Follow a change](#from-a-code-change-to-a-test-result) · [Read a report](#reading-the-report) · [See the benchmark](#benchmark) · [Use the Action](#use-it-in-another-repository) · [Explore the files](#file-guide)

## Quick start

Use Git, Node.js 22 and npm. Run these commands in a terminal.

```bash
git clone https://github.com/PalakBatra22/Smart-Test-Runner-.git
cd Smart-Test-Runner-
npm ci
npm run demo
```

`npm ci` installs the versions recorded in the lockfile. The demo simulates a change to `demo/src/session.js` without editing the file. The runner still performs real dependency discovery and Jest runs real tests.

**Why does the demo say “Selected 2/3” and “3 passed”?** The default `observe` mode checks the selection against the entire suite. To see the same example skip the date test, run:

```bash
node bin/smart.cjs --demo --mode select
```

| Test file | Why it matters | Observe | Select |
|---|---|---|---|
| `login.test.js` | Calls the changed session function directly | Run | Run |
| `checkout.test.js` | Calls checkout, which uses the session function | Run | Run |
| `date.test.js` | Uses an independent date formatter | Run | Skip |

A **test case** checks one behaviour. A **test file** can contain several cases. The runner chooses whole files, so Jest executes every enabled case in each chosen file.

## From a code change to a test result

```mermaid
flowchart TD
    A[Pull request or local edit] --> B[Git lists changed paths]
    B --> C[Jest finds related tests]
    B --> D[Check fixture and fallback rules]
    C --> E{Full run required?}
    D --> E
    E -->|Yes| F[Select every test file]
    E -->|No| G[Combine matching files]
    F --> H{Execution mode}
    G --> H
    H -->|Observe| I[Run all and check for missed failures]
    H -->|Select| J[Run selected files only]
    I --> K[Print results and write Actions summary]
    J --> K
```

1. **Find the changes.** For a PR, Git finds the last common ancestor of the target branch and the proposed commit. The runner compares that starting point with the proposed commit. A rename appears as an old path removed and a new one added.
2. **Discover test files.** Jest’s `--listTests` lists the suite. Its `--findRelatedTests` option follows dependencies from changed source files to tests. The runner starts the full listing and the first source lookup together to reduce waiting. It processes later source lookups sequentially.
3. **Apply project rules.** Include changed test files and configured fixture matches. A JavaScript `Map` stores each selected path once and collects the reasons for selecting it.
4. **Choose how much to run.** In `observe`, Jest runs the entire suite and the runner checks whether any failing file fell outside its selection. In `select`, Jest receives the chosen paths through `--runTestsByPath`. An empty selection skips execution in this mode.
5. **Report the outcome.** The runner reads Jest’s JSON results, prints a summary and passes Jest’s exit status back to CI. A failing test makes the GitHub check fail.

GitHub Actions starts the workflow. The GitHub-hosted runner is the machine executing it. Smart Test Runner makes the selection and reporting decisions. Jest supplies the dependency analysis and performs the assertions. Selection uses rules and dependencies, with no trained model or external AI service.

### Why the cart needs a rule

A fixture is sample data that a test uses. The checkout test reads `cart.json` from disk while it runs. A static import graph can miss that connection. [smart-tests.json](smart-tests.json) records it explicitly.

```json
{
  "fixtures": {
    "demo/fixtures/cart.json": ["demo/tests/checkout.test.js"]
  }
}
```

Use exact repository-relative paths. A mapping supplies the complete list for that input, so include every test file that depends on it. A valid cart-only edit selects checkout alone.

### When the runner selects everything

A single fallback reason expands the selection to the full suite. Examples include a deleted path, an unmapped non-code file such as a README, a recognised shared configuration file, a source file with no known tests, or a fixture mapping that is empty or points to an undiscovered test.

## Reproduce the pull-request experiments

Start with a clean checkout and try one change at a time. Save the edit, run `node bin/smart.cjs --mode select`, then undo just that edit before trying the next one. Omit `--demo` so the tool reads your actual Git changes.

| Experiment | Edit | Expected result |
|---|---|---|
| Introduce a session bug | In [session.js](demo/src/session.js), change `now < expiresAt` to `now <= expiresAt` | Login fails. Checkout passes. Date is skipped. |
| Preserve the behaviour | Replace the original expression with `expiresAt > now` | Login and checkout pass. Date is skipped. |
| Empty the shopping cart | Set `items` to `0` in [cart.json](demo/fixtures/cart.json) | Only checkout runs and fails. |
| Trigger a full run | Add a blank line to `README.md` | All three files run because the input is unmapped. |

**Why the first edit fails.** At the exact expiry time, `isActive(100, 100)` should return `false`. The expression `100 <= 100` returns `true`. The checkout test uses an earlier time, so it still passes. Selecting a test means the change could affect it, even when its assertions pass.

| What we verified on GitHub | Evidence |
|---|---|
| Observation caught the intentional expiry error. One of three files failed, with zero failing files outside the selection. | [PR #1](https://github.com/PalakBatra22/Smart-Test-Runner-/pull/1) · [Run](https://github.com/PalakBatra22/Smart-Test-Runner-/actions/runs/49518601153) |
| Selective execution ran both relevant files successfully and skipped date formatting. | [PR #2](https://github.com/PalakBatra22/Smart-Test-Runner-/pull/2) · [Run](https://github.com/PalakBatra22/Smart-Test-Runner-/actions/runs/49656332055) |
| A repeatable benchmark compared three approaches and tested concurrent discovery. | [PR #3](https://github.com/PalakBatra22/Smart-Test-Runner-/pull/3) · [Run](https://github.com/PalakBatra22/Smart-Test-Runner-/actions/runs/49674922089) |
| The report showed the full-suite fallback, three passing cases and 778 ms elapsed. | [PR #4](https://github.com/PalakBatra22/Smart-Test-Runner-/pull/4) · [Run](https://github.com/PalakBatra22/Smart-Test-Runner-/actions/runs/49678752122) |

## Reading the report

Open **Actions → Smart Test Runner → a workflow run → Summary** and scroll below the workflow diagram. [Open the recorded report](https://github.com/PalakBatra22/Smart-Test-Runner-/actions/runs/49678752122).

Here is the table from the full-suite example, reconstructed from the run log.

| Mode | Total files | Selected | Skipped by runner | Cases executed | Elapsed |
|---|---:|---:|---:|---:|---:|
| select | 3 | 3 | 0 | 3 | 778 ms |

- **Changed files** tells you what Git found. **Full-suite fallback** explains why the runner expanded the selection when needed.
- **Selected files and reasons** shows each file’s outcome and selection reason. The report also lists skipped files or, in observation mode, the outcomes of files outside the selection.
- **Cases executed** counts passed and failed cases. **Elapsed** includes change detection, discovery and execution. Checkout and dependency installation happen before that timer starts.
- For a failure, open the **tests** job and expand **Run ./** to inspect Jest’s expected and received values.

## Benchmark

Run `npm run benchmark` locally, or open **Actions → Test selection benchmark → Run workflow**. The benchmark also runs on PRs that change its script or workflow.

The script builds a temporary Git project with 30 pricing modules and 30 test files. Each file checks four quantities, giving **120 cases**. It changes `quantity * 1` to `quantity` in one module, verifies the expected case counts and checks that the changed module’s test passes. It removes the temporary project afterward.

Each method gets one warm-up and three timed runs in rotating order. The median is the middle time after sorting those three samples. Timings include process startup, discovery and test execution. Fixture creation and installation are excluded.

| Method | Cases run | Initial median | Median after concurrent discovery |
|---|---:|---:|---:|
| Full Jest | 120 | 1,071 ms | 1,265 ms |
| Jest with a supplied changed path | 4 | 382 ms | 442 ms |
| Smart Test Runner | 4 | 883 ms | 756 ms |

[Initial benchmark](https://github.com/PalakBatra22/Smart-Test-Runner-/actions/runs/49658510359) · [Follow-up benchmark](https://github.com/PalakBatra22/Smart-Test-Runner-/actions/runs/49674922089)

In the follow-up run, Smart Test Runner skipped **116 of 120 cases (96.67%)** and took **509 ms less (40.24%)** than full Jest. Jest’s built-in selection was fastest. It received the changed filename directly. Smart Test Runner also identified changes through Git, checked project rules and explained its decisions.

The two runs used separate CI environments, and even full Jest’s time varied. The timing difference between runs cannot be attributed entirely to concurrent discovery. This synthetic example measures one isolated change. Shared dependencies, multiple changed files and startup costs can reduce savings.

## Use it in another repository

Start with one Jest project at the repository root, a committed npm lockfile and Jest installed as a project dependency. Save the following as `.github/workflows/smart-tests.yml`. The example pins the Action to a commit and starts in observation mode.

```yaml
name: Smart Test Runner
on: [pull_request]
permissions:
  contents: read
jobs:
  tests:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
          ref: ${{ github.event.pull_request.head.sha }}
          persist-credentials: false
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm ci
      - uses: PalakBatra22/Smart-Test-Runner-@0112e1a48159ffcd029d668699e1f697ecaf44a8
        with:
          base: ${{ github.event.pull_request.base.sha }}
          head: ${{ github.event.pull_request.head.sha }}
          mode: observe
```

- `base` is the target commit. `head` is the proposed commit and defaults to `HEAD`. Full Git history allows Git to locate their common ancestor.
- `mode` defaults to `observe`. Review missed failures across representative PRs, then switch to `select` when the results support it. This repository’s own workflow already uses `select`.
- Add `smart-tests.json` at the root for runtime inputs. Keep periodic full runs to catch dependencies missed by static analysis.

## Command reference

| Command | What it does |
|---|---|
| `npm test` | Run all demo tests directly through Jest. |
| `npm run demo` | Simulate the session change in observation mode. |
| `node bin/smart.cjs --demo --mode select` | Simulate the change and execute the selected files. |
| `node bin/smart.cjs` | Observe staged, unstaged and untracked changes against the latest commit. |
| `node bin/smart.cjs --mode select` | Run the files selected for actual local edits. |
| `node bin/smart.cjs --base main --head HEAD --mode observe` | Compare committed branch changes against the common ancestor with main. Check out the tested commit first. |
| `npm run benchmark` | Run the isolated 120-case comparison. |

## File guide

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
| [bin/benchmark.cjs](bin/benchmark.cjs) | Builds the temporary pricing project, times the three methods and checks results. |
| [.github/workflows/benchmark.yml](.github/workflows/benchmark.yml) | Runs the benchmark manually or when its script or workflow changes. |

## Troubleshooting and limitations

- **Zero selected files?** Check `git status`. A clean working tree has no local changes. Use `--demo` or specify a committed range to try selection.
- **Git cannot resolve a revision?** Check the branch names and fetch full history. The current error path can stop before producing a report. Use `npm test` for a full run while fixing the range.
- **Jest found no tests?** Check the working directory, installed dependencies and Jest configuration. The runner stops when discovery returns zero files.
- **A test was missed?** Reproduce the change in observation mode. Check dynamic imports, files read at runtime and fixture mappings. A passing selective run only describes the cases that ran.
- **Selection took longer than expected?** Additional source paths require additional Jest lookups. Compare total elapsed time with the full suite on your own project.

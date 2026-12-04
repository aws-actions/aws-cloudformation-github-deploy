# AGENTS.md

Context for people and AI agents working in this repository. Topic details live in `.kiro/steering/`.

## What this is

A GitHub Action (`aws-actions/aws-cloudformation-github-deploy`) that deploys an AWS CloudFormation stack through change sets. Runtime is `node24`, entry point `dist/index.js`. Default branch is `master`.

## Architecture

| File                         | Job                                                                          |
| ---------------------------- | ---------------------------------------------------------------------------- |
| `action.yml`                 | Inputs, outputs, runtime. Public contract.                                   |
| `src/main.ts`                | Reads inputs, builds change set params, runs the deploy, sets outputs.       |
| `src/validation.ts`          | Input parsing and validation (zod).                                          |
| `src/deploy.ts`              | CloudFormation calls: create/execute change set, waiters, rollback recovery. |
| `src/event-streaming.ts`     | Polls and prints stack events during a deploy.                               |
| `src/changeset-formatter.ts` | Console and markdown change set output.                                      |
| `src/utils.ts`               | Proxy setup, parameter and URL helpers.                                      |
| `dist/`                      | Bundled output built by `ncc`. This is what runs.                            |
| `__tests__/`                 | Jest unit tests, one file per source area.                                   |

Flow: `main.ts` -> `validation.ts` -> `deploy.ts` (+ `event-streaming.ts`) -> outputs via `@actions/core`.

## Commands

| Task                     | Command                |
| ------------------------ | ---------------------- |
| Install                  | `npm ci`               |
| Compile (type check)     | `npm run build`        |
| Bundle to `dist/`        | `npm run pack`         |
| Lint                     | `npx eslint "**/*.ts"` |
| Unit tests with coverage | `npx jest --coverage`  |
| Lint + tests             | `npm test`             |
| Everything CI runs       | `npm run all`          |

## dist/ rebuild rule

`dist/` is committed. Any change to `src/`, `action.yml` runtime behavior, or dependencies requires `npm run build && npm run pack` and committing the `dist/` diff. The `Package` workflow fails a PR if `dist/` is stale (Dependabot PRs get it committed for them). Never hand-edit `dist/`.

## Conventions

- TypeScript, strict. Prettier and ESLint config are in the repo; run lint before committing.
- Every new action input is added in three places: `action.yml`, the `Inputs` type and parsing in `src/main.ts` / `src/validation.ts`, and the README inputs section. Add a test for each.
- Tests mock AWS with `aws-sdk-client-mock`. No unit test may call AWS or the network.
- Coverage thresholds are in `jest.config.js` (90% statements/lines/functions, 70% branches). Do not lower them.
- Commit messages follow Conventional Commits (`fix:`, `feat:`, `chore:`, `docs:`).
- Keep changes small. One concern per PR. Use the PR template.
- Public text (PR titles, bodies, commit messages, comments) stays neutral and factual.

## Release process

See `.kiro/steering/release.md` and `docs/RELEASING.md`. Short form: changelog, version bump, rebuild `dist/`, tag `vX.Y.Z`, GitHub release, then move the major tag (`v2`) after manual approval.

## Do not

- Do not edit `dist/` by hand, or commit without rebuilding it after source changes.
- Do not change `package-lock.json` or dependency versions unless the task is a dependency update.
- Do not commit secrets, account IDs, role ARNs or keys. Use repository variables and secrets.
- Do not run workflows that use AWS credentials on fork pull requests.
- Do not close issues or PRs, force-push, or move release tags without owner approval.
- Do not lower coverage thresholds or skip tests to get green.

## Agents

Kiro CLI agents live in `.kiro/agents/`: `issue-triage`, `issue-worker`, `pr-reviewer`. How to run them: `docs/AGENTS.md`.

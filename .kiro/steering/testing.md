# Testing

## Layers

| Layer             | Where                                                   | Runs                                       | AWS needed        |
| ----------------- | ------------------------------------------------------- | ------------------------------------------ | ----------------- |
| Unit              | `__tests__/*.test.ts` (jest)                            | every PR, `npm test`                       | no                |
| Integration / e2e | `test-templates/` + `.github/workflows/integration.yml` | manual dispatch or `run-integration` label | yes, test account |

## Unit tests

- Jest with `ts-jest`, `jest-circus`. Test files end in `.test.ts`.
- Mock AWS with `aws-sdk-client-mock` and `aws-sdk-client-mock-jest`. Mock `@actions/core`.
- One file per source area: `main`, `deploy`, `event-streaming`, `changeset-formatter`, `utils`.
- Cover set, unset, empty and invalid inputs, and error paths.
- A bug fix starts with a failing test that reproduces it.
- Coverage thresholds in `jest.config.js` must hold. Do not lower them.

## Integration tests

- Templates live in `test-templates/`. Each is small, cheap and has no IAM or networking.
- The workflow runs the local action (`uses: ./`) against a real account, then deletes the stack even on failure.
- Stack names include the run ID so runs do not collide.
- Add a template and a workflow step when a feature needs real CloudFormation behavior (waiters, event order, nested stacks).
- Integration setup values come from repository variables. Never put account IDs, ARNs or keys in files.

## Before a PR

`npm run build && npm run pack && npx eslint "**/*.ts" && npx jest --coverage` all pass, and `git status` shows `dist/` committed.

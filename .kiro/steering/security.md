# Security practices

- Never commit secrets, keys, account IDs or role ARNs. Use repository variables and secrets.
- Workflows that use AWS credentials:
  - authenticate with OIDC (`role-to-assume`), not long-lived keys;
  - set `permissions` to the minimum (`id-token: write`, `contents: read`);
  - run only on `workflow_dispatch` or a label added by a maintainer;
  - never run on pull requests from forks;
  - use a protected GitHub Environment.
- Never use `pull_request_target` with a checkout of PR code.
- In workflows, pass `${{ ... }}` values through `env:` and reference them as shell variables. Do not interpolate untrusted values into `run:` scripts.
- Pin third-party actions to a major tag at least; prefer a full commit SHA for workflows with write access.
- Treat all input values, template contents and CloudFormation responses as untrusted. Validate at the boundary (`src/validation.ts`).
- Do not log secrets or full parameter values. Keep `core.setSecret` for sensitive values.
- Dependency changes go in dedicated PRs, with `npm audit` output reviewed.
- Report vulnerabilities privately through the repository security policy, not in public issues or PR text.

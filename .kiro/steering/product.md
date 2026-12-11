# Product

The action deploys a CloudFormation stack from a GitHub workflow. It creates a change set, optionally executes it, streams stack events, and exposes outputs.

## Modes

- Create and execute (default).
- Create change set only (`no-execute-changeset: true`), for review workflows.
- Execute an existing change set (`execute-change-set-id`).
- Drift-aware change sets (`deployment-mode: REVERT_DRIFT`).
- Nested stack change sets, S3 template upload for large templates, HTTP proxy support.

## Public contract

`action.yml` inputs and outputs are the public API. Users pin `@v2`. Rules:

- Do not rename or remove an input or output within a major version.
- New inputs must be optional and keep current behavior when unset.
- A behavior change that can break existing workflows needs a major version.
- Every input is documented in `action.yml` and the README.

## Users

CI authors deploying stacks on AWS. They read the Actions log, so messages must be clear and errors must say what to change.

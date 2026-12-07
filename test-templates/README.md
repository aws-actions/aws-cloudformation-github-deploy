# Integration test templates

Templates here are deployed by `.github/workflows/integration.yml` against a real AWS test account. Unit tests stay in `__tests__/` and never call AWS.

## Rules for templates

- Small, cheap, fast to create and delete.
- No IAM resources, no networking, no secrets.
- Parameters have defaults.
- Outputs are what the test asserts on.

## Adding a scenario

1. Add a template here.
2. Add a step to the `integration` job: run `uses: ./` with a stack name that includes `${{ github.run_id }}`, then assert on the outputs.
3. Cleanup runs in an `if: always()` step. Make sure your stack name is covered.

## Test account setup (placeholders, to be filled in by the owner)

Repository variables (Settings > Secrets and variables > Actions > Variables):

| Variable            | Meaning                                                                    |
| ------------------- | -------------------------------------------------------------------------- |
| `AWS_TEST_ROLE_ARN` | `<PLACEHOLDER>` IAM role trusted for GitHub OIDC, scoped to this repo only |
| `AWS_TEST_REGION`   | `<PLACEHOLDER>` region for test stacks                                     |

Also create a GitHub Environment named `integration-test` with required reviewers. The workflow does not run until these exist.

The role needs only: CloudFormation create/describe/execute/delete on stacks named `gha-itest-*`, and the permissions of the resources in the templates (for `basic-stack.yml`: `ssm:PutParameter`, `ssm:DeleteParameter`, `ssm:GetParameter*` on `/*` for the test parameters).

Trust policy: OIDC provider `token.actions.githubusercontent.com`, audience `sts.amazonaws.com`, subject limited to this repository and the `integration-test` environment.

# Integration test templates

Templates here are deployed by hand against a real AWS test account. Unit tests stay in `__tests__/` and never call AWS.

## Rules for templates

- Small, cheap, fast to create and delete.
- No IAM resources, no networking, no secrets.
- Parameters have defaults.
- Outputs are what the test asserts on.

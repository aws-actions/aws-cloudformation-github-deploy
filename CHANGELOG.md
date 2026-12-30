# Changelog

All notable changes to this project will be documented in this file. See [standard-version](https://github.com/conventional-changelog/standard-version) for commit guidelines.

## [Unreleased]

## [2.5.1] - 2026-12-30

### Bug Fixes

- `termination-protection` is applied to new stacks again (#241, thanks @Bungic)
- Clearer error when termination protection cannot be set (#244)

### Chore

- Added Dependabot configuration for npm and GitHub Actions (#243)

## [2.5.0] - 2026-12-16

### Features

- **Use Previous Parameter Values**: Added `use-previous-parameter-values` input to keep the current value of parameters not set in `parameter-overrides` (#237)
- **YAML Map for Parameter Overrides**: `parameter-overrides` also accepts a YAML or JSON map (#238)
- **No Wait**: Added `no-wait` input to return once CloudFormation accepts the execution (#239, #199)

### Bug Fixes

- The action waits for change set cleanup and fails when change set creation does not complete (#236)

## [2.4.0] - 2026-12-14

### Features

- **Express Mode**: Added `deployment-config` input, passed to CloudFormation as `DeploymentConfig` (`Mode`, `DisableRollback`) (#226)
- **Use Previous Template**: Added `use-previous-template` input for updates without a `template` (#229, #182)
- **Stack Policy**: Added `stack-policy` input, applied with `SetStackPolicy` (#230, #56)
- **Delete Mode**: Added `mode: delete` to delete a stack and wait for completion (#231, #149)

### Bug Fixes

- `disable-rollback` is passed to `ExecuteChangeSet` again (#226)
- A missing stack is detected correctly on first deploy (#227, #214)
- `capabilities: none` sends no capabilities (#228, #134)
- The first event poll no longer pages through the whole stack history (#219)
- The summary no longer says the stack is up to date when stack events could not be read (#234, #233)

### Other

- Documented the IAM permissions required by optional inputs (#232)

## [2.3.0] - 2026-12-07

### Bug Fixes

- Fail proxy requests when the proxy CONNECT reply is not 200 (#220)
- **Nested Stack Events**: Fixed event monitoring for nested stacks (#202)

### Dependencies

- Routine dependency updates (#222)
- Bump undici from 6.24.1 to 6.28.0 (#204)
- Bump js-yaml from 4.1.1 to 4.3.1 (#205, #206, #211)
- Bump brace-expansion (#208, #215)
- Bump fast-xml-builder from 1.1.5 to 1.2.0 (#200)
- Bump dev dependencies: handlebars (#216), browserslist (#209), @humanfs/node (#207), baseline-browser-mapping (#210)

## [2.2.0] - 2026-04-27

### Features

- **S3 Template Upload**: Added `s3-bucket` and `s3-prefix` inputs to automatically upload large templates to S3 before creating change sets, avoiding the 51,200 byte inline template limit (#180, #196)

### Bug Fixes

- **Incomplete Event Monitoring**: Fixed event streaming dropping concurrent events that shared the same timestamp. Now uses API-provided `EventId` for deduplication and paginates through all events (#195, #197)

## [2.1.0] - 2026-04-01

### Features

- **ROLLBACK_COMPLETE Recovery**: Automatically delete and recreate stacks stuck in `ROLLBACK_COMPLETE` state (#107, #191)

### Chore

- **Node.js 24**: Upgraded action runtime from Node.js 20 to Node.js 24 (#184, #192)
- Updated CI workflow to use Node.js 24 and latest action versions

### Dependencies

- Bump undici from 6.23.0 to 6.24.0 (#185)
- Bump fast-xml-parser and @aws-sdk/client-cloudformation (#183)
- Bump minimatch (#181)
- Bump flatted from 3.3.3 to 3.4.2 (#186)
- Bump picomatch (#188)
- Bump handlebars from 4.7.8 to 4.7.9 (#189)

## [2.0.0] - 2026-02-02

### Features

- **Enhanced Change Set Support**: Added three-mode operation for better change set management
  - Create & Execute (default behavior)
  - Create Only (`no-execute-changeset: true`) with detailed change set information outputs
  - Execute Only (`execute-change-set-id`) for executing pre-created change sets
- **Rich Change Set Information**: New outputs when creating change sets without execution
  - `change-set-id` - The change set ID
  - `change-set-name` - The change set name
  - `has-changes` - Boolean indicating if changes exist
  - `changes-count` - Number of changes in the change set
  - `changes-summary` - JSON summary of all changes with detailed information
- **Drift-Aware Change Sets**: Added `deployment-mode: "REVERT_DRIFT"` support for creating change sets that revert resource drift
- **Enhanced Change Set Visibility**: Using `IncludePropertyValues: true` to show actual before/after property values
- **Missing Parameter**: Added `include-nested-stacks-change-set` parameter to action.yml (was implemented but not documented)

### Dependencies

- Updated AWS SDK v3 to latest version (3.935.0)
- Updated TypeScript to 5.9.3 with compatible ESLint plugins
- Updated all development dependencies to latest versions
- Fixed security vulnerabilities in dependencies

## Features

#12, #13 Supporting more input parameters
#17 Use stack name to filter for current stack
#23 Output to GitHub actions

## Bug Fixes

# AWS CloudFormation "Deploy CloudFormation Stack" Action for GitHub Actions

![Package](https://github.com/aws-actions/aws-cloudformation-github-deploy/workflows/Package/badge.svg)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

Deploys AWS CloudFormation Stacks.

## Usage

```yaml
- name: Deploy to AWS CloudFormation
  uses: aws-actions/aws-cloudformation-github-deploy@v2.0.0
  with:
    name: MyStack
    template: myStack.yaml
    parameter-overrides: 'MyParam1=myValue,MyParam2=${{ secrets.MY_SECRET_VALUE }}'
```

The action can be passed a CloudFormation Stack `name` and a `template` file. The `template` file can be a local file existing in the working directory, or a URL to template that exists in an [Amazon S3](https://aws.amazon.com/s3/) bucket. It will create the Stack if it does not exist, or create a [Change Set](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-updating-stacks-changesets.html) to update the Stack. An update fails by default when the Change Set is empty. Setting `fail-on-empty-changeset: false` will override this behavior and not throw an error.

## Enhanced Change Set Support

This action supports four modes of operation for better change set management:

### 1. Create & Execute (Default)

```yaml
- name: Deploy CloudFormation Stack
  uses: aws-actions/aws-cloudformation-github-deploy@v2.0.0
  with:
    name: MyStack
    template: myStack.yaml
```

### 2. Create Change Set Only (Review Mode)

```yaml
- name: Create Change Set for Review
  id: create-changeset
  uses: aws-actions/aws-cloudformation-github-deploy@v2.0.0
  with:
    mode: 'create-only'
    name: MyStack
    template: myStack.yaml

# Review the outputs
- name: Display Change Set Information
  run: |
    echo "Change Set ID: ${{ steps.create-changeset.outputs.change-set-id }}"
    echo "Has Changes: ${{ steps.create-changeset.outputs.has-changes }}"
    echo "Changes Count: ${{ steps.create-changeset.outputs.changes-count }}"
    echo "Changes Summary: ${{ steps.create-changeset.outputs.changes-summary }}"
```

### 3. Execute Existing Change Set

```yaml
- name: Execute Change Set
  uses: aws-actions/aws-cloudformation-github-deploy@v2.0.0
  with:
    mode: 'execute-only'
    name: MyStack
    execute-change-set-id: ${{ steps.create-changeset.outputs.change-set-id }}
```

### 4. Delete a Stack

> **Warning:** `mode: delete` deletes the stack named by `name` and the resources it manages. It runs only when you set it explicitly.

```yaml
- name: Delete Stack
  uses: aws-actions/aws-cloudformation-github-deploy@v2
  with:
    mode: 'delete'
    name: MyStack
```

The action waits for the deletion to finish and fails if it does not. If the stack does not exist, nothing happens and the step succeeds. If termination protection is enabled on the stack, the action fails without deleting it. Only `name`, `timeout-in-minutes` and `no-wait` are used in this mode; other inputs are ignored. Requires `cloudformation:DeleteStack`.

### Drift-Aware Change Sets

Create change sets that can revert resource drift:

```yaml
- name: Create Drift-Reverting Change Set
  uses: aws-actions/aws-cloudformation-github-deploy@v2.0.0
  with:
    mode: 'create-only'
    name: MyStack
    template: myStack.yaml
    deployment-mode: 'REVERT_DRIFT'
```

### Express Deployments

Set `deployment-config` to a YAML or JSON object that maps to the CloudFormation `DeploymentConfig` structure. Supported keys are `Mode` (`STANDARD` or `EXPRESS`) and `DisableRollback` (`true` or `false`). `EXPRESS` completes stack operations when resource configuration is applied, without waiting for resources to become ready to serve traffic. Unknown keys and invalid values fail the action. When empty, nothing is sent.

```yaml
- name: Deploy with express mode
  uses: aws-actions/aws-cloudformation-github-deploy@v2
  with:
    name: MyStack
    template: myStack.yaml
    deployment-config: |
      Mode: EXPRESS
      DisableRollback: false
```

JSON also works: `deployment-config: '{"Mode":"EXPRESS","DisableRollback":false}'`.

Express mode turns rollback off by default (see the [express mode guide](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/cloudformation-express-mode.html) and the [DeploymentConfig reference](https://docs.aws.amazon.com/AWSCloudFormation/latest/APIReference/API_DeploymentConfig.html)). To avoid a surprise, the action requires `DisableRollback` to be set explicitly whenever `Mode` is `EXPRESS`; set it to `false` to keep rollback. `DisableRollback` may also be used with `STANDARD` or without `Mode`. The action fails before calling AWS if `DisableRollback` is `false` in `deployment-config` while the `disable-rollback` input is `true`. Because `disable-rollback` defaults to `false`, it counts as set only when it is `true`.

### PR Review Workflow

Automatically comment on pull requests with change set details:

```yaml
name: CloudFormation PR Review

on:
  pull_request:
    types: [opened, synchronize, reopened]
    paths:
      - '**.yaml'
      - '**.yml'

permissions:
  id-token: write
  contents: read
  pull-requests: write

jobs:
  review-changes:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Configure AWS credentials
        uses: aws-actions/configure-aws-credentials@v4
        with:
          role-to-assume: ${{ secrets.AWS_ROLE_ARN }}
          aws-region: us-east-1

      - name: Create change set for PR review
        id: create-cs
        uses: aws-actions/aws-cloudformation-github-deploy@v2.0.0
        with:
          mode: 'create-only'
          name: pr-review-${{ github.event.pull_request.number }}
          template: template.yaml
          parameter-overrides: 'Environment=preview'
        continue-on-error: true

      - name: Post change set review
        if: always()
        uses: actions/github-script@v7
        env:
          CHANGES_MARKDOWN: ${{ steps.create-cs.outputs.changes-markdown }}
        with:
          script: |
            const outcome = '${{ steps.create-cs.outcome }}';
            const hasChanges = '${{ steps.create-cs.outputs.has-changes }}';
            const changesMarkdown = process.env.CHANGES_MARKDOWN;

            let comment = '';

            if (outcome === 'failure') {
              comment += '## 🔍 CloudFormation Change Set Review\n\n';
              comment += '❌ **Failed to create change set**\n\n';
              comment += `Check the [workflow logs](${context.serverUrl}/${context.repo.owner}/${context.repo.repo}/actions/runs/${context.runId}) for details.\n`;
            } else if (hasChanges === 'false') {
              comment += '## 🔍 CloudFormation Change Set Review\n\n';
              comment += '✅ **No changes detected**\n\n';
              comment += 'The change set is empty - no infrastructure changes will be made.\n';
            } else {
              comment += changesMarkdown + '\n\n';
            }

            comment += '\n---\n';
            comment += `*Stack:* \`pr-review-${{ github.event.pull_request.number }}\` | `;
            comment += `*Workflow:* [Run #${{ github.run_number }}](${context.serverUrl}/${context.repo.owner}/${context.repo.repo}/actions/runs/${context.runId})`;

            // Find and update existing comment or create new one
            const { data: comments } = await github.rest.issues.listComments({
              owner: context.repo.owner,
              repo: context.repo.repo,
              issue_number: context.issue.number
            });

            const botComment = comments.find(c =>
              c.user.type === 'Bot' && c.body.includes('CloudFormation Change Set')
            );

            if (botComment) {
              await github.rest.issues.updateComment({
                owner: context.repo.owner,
                repo: context.repo.repo,
                comment_id: botComment.id,
                body: comment
              });
            } else {
              await github.rest.issues.createComment({
                owner: context.repo.owner,
                repo: context.repo.repo,
                issue_number: context.issue.number,
                body: comment
              });
            }

      - name: Cleanup PR review stack
        if: always()
        run: |
          aws cloudformation delete-stack --stack-name pr-review-${{ github.event.pull_request.number }} || true
```

This workflow will:

- Create a change set when PRs are opened or updated
- Post a collapsible comment showing all resource changes
- Update the same comment on subsequent pushes
- Handle failures and empty change sets gracefully
- Clean up the preview stack after review

### Inputs

A few inputs are highlighted below. See [action.yml](action.yml) for the full documentation for this action's inputs and outputs.

#### stack-policy (OPTIONAL)

Applies a [stack policy](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/protect-stack-resources.html) to the stack with `SetStackPolicy` after the change set is executed. The value can be a path to a JSON file, an S3 URL, or the policy JSON itself. For a new stack, the policy is set after the stack is created, so it protects later updates. It is not applied in `create-only` or `execute-only` mode, or when `no-execute-changeset` is true. Requires `cloudformation:SetStackPolicy`.

```yaml
- uses: aws-actions/aws-cloudformation-github-deploy@v2
  with:
    name: MyStack
    template: myStack.yaml
    stack-policy: stack-policy.json
```

#### use-previous-template (OPTIONAL)

Set `use-previous-template: true` to update an existing stack with its current template, for example to change only parameters or tags. Omit `template` in this case. The action fails if `template` is also set, or if the stack does not exist yet.

```yaml
- uses: aws-actions/aws-cloudformation-github-deploy@v2
  with:
    name: MyStack
    use-previous-template: true
    parameter-overrides: 'ImageTag=v2'
```

#### parameter-overrides (OPTIONAL)

To override parameter values in the template you can provide a string or a file that is either local or an URL.

By default, a parameter that is not listed in `parameter-overrides` gets the default value from the template on every update, even if the stack had another value. Set `use-previous-parameter-values: true` to keep the stack's current value for those parameters instead.

Override multiple parameters separated by commas: `"MyParam1=myValue1,MyParam2=myValue2"`

Override a comma delimited list: `"MyParam1=myValue1,MyParam1=myValue2"` or `MyParam1="myValue1,myValue2"`

Override parameters with a YAML map, one `Name: value` per line. Use a block scalar (`|`) so the input stays a string. Numbers and booleans are sent as written (`1.10` stays `1.10`). A list is joined with commas, for `CommaDelimitedList` parameters. A nested map is rejected. Quote a value that contains `: ` or ` #`, or that comes from an expression whose value you do not control.

```yaml
parameter-overrides: |
  BucketName: my-bucket-${{ inputs.region }}
  RetentionInDays: 90
  Subnets:
    - subnet-1
    - subnet-2
```

The input is read as a YAML map when it parses as one and no key contains `=`. Otherwise the `Name=value` format above is used.

Override parameters using a local JSON file: `"file:///${{ github.workspace }}/parameters.json"` with a file named `parameters.json` at the root of the repository:

```json
[
  {
    "ParameterKey": "MyParam1",
    "ParameterValue": "myValue1"
  }
]
```

#### tags (OPTIONAL)

Tags for the stack, as a YAML map, a YAML list of `Key`/`Value` pairs, or the same as JSON. An input that cannot be parsed is ignored with a warning.

```yaml
tags: |
  Owner: platform-team
  Environment: production
```

```yaml
tags: '[{"Key": "Owner", "Value": "platform-team"}]'
```

#### use-previous-parameter-values (OPTIONAL)

Set `use-previous-parameter-values: true` to keep the current value of every parameter that is not set in `parameter-overrides` when the stack is updated. The action sends those parameters with `UsePreviousValue: true`. The default is `false`, which sends only the parameters in `parameter-overrides`, so CloudFormation uses the template default for the others.

- A parameter that is new in the template has no previous value, so it gets its template default (or must be set in `parameter-overrides` if it has none).
- When the stack does not exist yet, there is nothing to keep. The input is ignored and the stack is created with `parameter-overrides` and the template defaults.
- To read the template's parameter names, the action calls `GetTemplateSummary`, which needs `cloudformation:GetTemplateSummary`. With `use-previous-template: true` it uses the stack's own parameters and makes no extra call.

```yaml
- uses: aws-actions/aws-cloudformation-github-deploy@v2
  with:
    name: MyStack
    template: myStack.yaml
    parameter-overrides: 'ImageTag=v2'
    use-previous-parameter-values: true
```

#### no-wait (OPTIONAL)

Set `no-wait: true` to end the step as soon as CloudFormation accepts the change set execution, instead of waiting for the stack create or update to finish. This saves runner time on long deployments. It works in the default mode, in `execute-only` mode, and in `delete` mode (the step ends once the deletion has started).

> **Warning:** With `no-wait`, a stack operation that fails or rolls back after it has started is not reported by this step, and the step still succeeds. Check the stack status in CloudFormation or in a later step.

- `stack-id` and the change set outputs (`change-set-id`, `change-set-name`, `has-changes`, `changes-count`, `changes-summary`, `changes-markdown`) are set. Stack outputs are not, because they are not final yet.
- Stack events are not streamed to the log.
- The action fails at the start if `no-wait` is combined with `no-execute-changeset`, mode `create-only` (nothing is executed, so there is nothing to wait for), or `stack-policy` (it is applied after the stack operation finishes).
- A stack in `ROLLBACK_COMPLETE` is still deleted and the action waits for that before it creates the stack again.

```yaml
- uses: aws-actions/aws-cloudformation-github-deploy@v2
  with:
    name: MyStack
    template: myStack.yaml
    no-wait: true
```

#### capabilities (OPTIONAL)

A comma-delimited list of capabilities to acknowledge, for example `CAPABILITY_IAM,CAPABILITY_NAMED_IAM`. The default is `CAPABILITY_IAM`. Because an empty value uses the default, set `capabilities: none` to send no capabilities. A template that needs a capability then fails in CloudFormation instead of being acknowledged.

> You can learn more about [AWS CloudFormation](https://aws.amazon.com/cloudformation/)

## Credentials and Region

This action relies on the [default behavior of the AWS SDK for Javascript](https://docs.aws.amazon.com/sdk-for-javascript/v2/developer-guide/setting-credentials-node.html) to determine AWS credentials and region.
Use [the `aws-actions/configure-aws-credentials` action](https://github.com/aws-actions/configure-aws-credentials) to configure the GitHub Actions environment with environment variables containing AWS credentials and your desired region.

We recommend following [Amazon IAM best practices](https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html) for the AWS credentials used in GitHub Actions workflows, including:

- Do not store credentials in your repository's code. You may use [GitHub Actions secrets](https://help.github.com/en/actions/automating-your-workflow-with-github-actions/creating-and-using-encrypted-secrets) to store credentials and redact credentials from GitHub Actions workflow logs.
- [Create an individual IAM user](https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html#create-iam-users) with an access key for use in GitHub Actions workflows, preferably one per repository. Do not use the AWS account root user access key.
- [Grant least privilege](https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html#grant-least-privilege) to the credentials used in GitHub Actions workflows. Grant only the permissions required to perform the actions in your GitHub Actions workflows. See the Permissions section below for the permissions required by this action.
- [Rotate the credentials](https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html#rotate-credentials) used in GitHub Actions workflows regularly.
- [Monitor the activity](https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html#keep-a-log) of the credentials used in GitHub Actions workflows.

## Permissions

This action requires the following minimum set of permissions:

> We recommend to read [AWS CloudFormation Security Best Practices](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/best-practices.html)

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "cloudformation:DescribeStacks",
        "cloudformation:CreateChangeSet",
        "cloudformation:DescribeChangeSet",
        "cloudformation:DeleteChangeSet",
        "cloudformation:ExecuteChangeSet",
        "cloudformation:DescribeEvents"
      ],
      "Resource": "*"
    }
  ]
}
```

### Permissions for optional inputs

The list above is what every deploy needs. Some inputs call other APIs. Add the actions below only for the inputs you use.

| Input                           | Extra IAM actions                            | When needed                                                               |
| ------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------- |
| `stack-policy`                  | `cloudformation:SetStackPolicy`              | When `stack-policy` is set. The call fails without it.                    |
| `termination-protection`        | `cloudformation:UpdateTerminationProtection` | When it is true and the stack is new. The call fails without it.          |
| `use-previous-parameter-values` | `cloudformation:GetTemplateSummary`          | When it is true, the stack exists and `use-previous-template` is not set. |
| `mode: delete`                  | `cloudformation:DeleteStack`                 | In `delete` mode.                                                         |
| `role-arn`                      | `iam:PassRole` on that role                  | When `role-arn` is set. The caller needs it, not the role.                |
| `s3-bucket`                     | `s3:PutObject` on the bucket and prefix      | When `s3-bucket` is set and `template` is a local file.                   |

`cloudformation:DeleteStack` is also used to remove a stack stuck in `ROLLBACK_COMPLETE` before it is recreated, in any mode.

### API Calls Made by This Action

The action makes the following AWS CloudFormation API calls depending on the operation mode:

**All Modes:**

- `DescribeStacks` - Check if stack exists and get current status
- `CreateChangeSet` - Create change set for stack creation or updates
- `DescribeChangeSet` - Check change set status and retrieve changes
- `GetTemplateSummary` - Read the template's parameter names (only when `use-previous-parameter-values` is true and the stack is updated with a new template)

**Create & Execute Mode (default):**

- `ExecuteChangeSet` - Execute the created change set
- `SetStackPolicy` - Apply the stack policy (only when `stack-policy` is set)
- `UpdateTerminationProtection` - Enable termination protection (only when `termination-protection` is true and the stack is new)
- `DescribeStacks` - Get final stack status and outputs after execution

**Create Only Mode:**

- No additional calls (change set left for manual review/execution)

**Execute Only Mode:**

- `ExecuteChangeSet` - Execute existing change set by ID
- `DescribeStacks` - Get final stack status and outputs after execution

**Delete Mode:**

- `DescribeStacks` - Check that the stack exists and whether termination protection is enabled
- `DeleteStack` - Delete the stack

**Error Reporting (when change set creation fails):**

- `DescribeEvents` - Retrieve detailed error information for validation failures
- `DeleteChangeSet` - Clean up failed change sets and change sets whose creation did not complete (unless `no-delete-failed-changeset` is set)

**ROLLBACK_COMPLETE Recovery:**

- `DeleteStack` - Automatically delete stacks stuck in `ROLLBACK_COMPLETE` state before recreating

**Event Streaming (during stack operations):**

- `DescribeEvents` - Monitor real-time CloudFormation events during deployment

## Example

You want to run your microservices with [Amazon Elastic Kubernetes Services](https://aws.amazon.com/eks/) and leverage the best-practices to run the cluster? Using this GitHub Action you can customize and deploy the [modular and scalable Amazon EKS architecture](https://aws.amazon.com/quickstart/architecture/amazon-eks/) provided in an AWS Quick Start to your AWS Account. The following workflow enables you to create and update a Kubernetes cluster using a manual workflow trigger.

You only have to create an [Amazon EC2 key pair](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-key-pairs.html) to run this workflow.

```yaml
name: Deploy Cluster

on:
  workflow_dispatch:
    inputs:
      region:
        description: 'AWS Region'
        required: true
        default: 'eu-west-1'
      keypair:
        description: 'SSH Key Pair'
        required: true

jobs:
  cluster:
    name: Deploy stack to AWS
    runs-on: ubuntu-latest
    outputs:
      env-name: ${{ steps.env-name.outputs.environment }}
    steps:
      - name: Checkout
        uses: actions/checkout@v2

      - name: Configure AWS credentials
        id: creds
        uses: aws-actions/configure-aws-credentials@v1
        with:
          aws-access-key-id: ${{ secrets.AWS_ACCESS_KEY_ID }}
          aws-secret-access-key: ${{ secrets.AWS_SECRET_ACCESS_KEY }}
          aws-region: ${{ github.event.inputs.region}}

      - name: Configure environment name
        id: env-name
        env:
          REPO: ${{ github.repository }}
        run: |
          ENVIRONMENT=`echo $REPO | tr "/" "-"`
          echo "Environment name: $ENVIRONMENT"
          echo "environment=$ENVIRONMENT" >> $GITHUB_OUTPUT

      - name: Deploy Amazon EKS Cluster
        id: eks-cluster
        uses: aws-actions/aws-cloudformation-github-deploy@master
        with:
          name: ${{ steps.env-name.outputs.environment }}-cluster
          template: https://s3.amazonaws.com/aws-quickstart/quickstart-amazon-eks/templates/amazon-eks-master.template.yaml
          fail-on-empty-changeset: false
          parameter-overrides: >-
            AvailabilityZones=${{ github.event.inputs.region }}a,
            AvailabilityZones=${{ github.event.inputs.region }}c,
            KeyPairName=${{ github.event.inputs.keypair }},
            NumberOfAZs=2,
            ProvisionBastionHost=Disabled,
            EKSPublicAccessEndpoint=Enabled,
            EKSPrivateAccessEndpoint=Enabled,
            RemoteAccessCIDR=0.0.0.0/0
```

### Proxy Configuration

If you run in self-hosted environments and in secured environment where you need use a specific proxy you can set it in the action manually.

Additionally this action will always consider already configured proxy in the environment.

Manually configured proxy:

```yaml
uses: aws-actions/aws-cloudformation-github-deploy@v2.0.0
with:
  name: eks-primary
  template: https://s3.amazonaws.com/aws-quickstart/quickstart-amazon-eks/templates/amazon-eks-master.template.yaml
  fail-on-empty-changeset: false
  http-proxy: 'http://companydomain.com:3128'
```

Proxy configured in the environment variable:

```bash
# Your environment configuration
HTTP_PROXY="http://companydomain.com:3128"
```

The action will read the underlying proxy configuration from the environment and you don't need to configure it in the action.

## License

[MIT](/LICENSE)

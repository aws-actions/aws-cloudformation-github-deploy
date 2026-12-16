import * as path from 'path'
import * as core from '@actions/core'
import {
  CloudFormationClient,
  CreateChangeSetCommandInput,
  CreateStackCommandInput,
  Capability,
  DeploymentConfig,
  CloudFormationServiceException
} from '@aws-sdk/client-cloudformation'
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3'
import * as fs from 'fs'
import {
  displayChangeSet,
  generateChangeSetMarkdown
} from './changeset-formatter'
import {
  deployStack,
  getStackOutputs,
  deleteStack,
  setStackPolicy,
  executeExistingChangeSet
} from './deploy'
import { isUrl, configureProxy, parseBoolean } from './utils'
import { validateAndParseInputs } from './validation'
import { NodeHttpHandler } from '@smithy/node-http-handler'
import { EventMonitorImpl, EventMonitorConfig } from './event-streaming'

// Validated by core.getInput() which throws if not set
export type CreateStackInputWithName = CreateStackCommandInput & {
  StackName: string
  IncludeNestedStacksChangeSet?: boolean
  DeploymentMode?: 'REVERT_DRIFT'
  UsePreviousTemplate?: boolean
  UsePreviousParameterValues?: boolean
  DeploymentConfig?: DeploymentConfig
}

export type CreateChangeSetInput = CreateChangeSetCommandInput
export type InputNoFailOnEmptyChanges = '1' | '0'
export type InputCapabilities =
  'CAPABILITY_IAM' | 'CAPABILITY_NAMED_IAM' | 'CAPABILITY_AUTO_EXPAND'

export type Inputs = {
  [key: string]: string
}

// The custom client configuration for the CloudFormation clients.
let clientConfiguration = {
  customUserAgent: 'aws-cloudformation-github-deploy-for-github-actions'
}
export async function run(): Promise<void> {
  try {
    /* istanbul ignore next */
    const { GITHUB_WORKSPACE = __dirname } = process.env

    // Collect all inputs
    const rawInputs: Record<string, string | undefined> = {
      mode: core.getInput('mode', { required: false }),
      name: core.getInput('name', { required: true }),
      template: core.getInput('template', { required: false }),
      'stack-policy': core.getInput('stack-policy', { required: false }),
      'use-previous-template': core.getInput('use-previous-template', {
        required: false
      }),
      'use-previous-parameter-values': core.getInput(
        'use-previous-parameter-values',
        { required: false }
      ),
      capabilities: core.getInput('capabilities', { required: false }),
      'parameter-overrides': core.getInput('parameter-overrides', {
        required: false
      }),
      'fail-on-empty-changeset': core.getInput('fail-on-empty-changeset', {
        required: false
      }),
      'no-execute-changeset': core.getInput('no-execute-changeset', {
        required: false
      }),
      'no-delete-failed-changeset': core.getInput(
        'no-delete-failed-changeset',
        { required: false }
      ),
      'disable-rollback': core.getInput('disable-rollback', {
        required: false
      }),
      'timeout-in-minutes': core.getInput('timeout-in-minutes', {
        required: false
      }),
      'notification-arns': core.getInput('notification-arns', {
        required: false
      }),
      'role-arn': core.getInput('role-arn', { required: false }),
      tags: core.getInput('tags', { required: false }),
      'termination-protection': core.getInput('termination-protection', {
        required: false
      }),
      'http-proxy': core.getInput('http-proxy', { required: false }),
      'change-set-name': core.getInput('change-set-name', { required: false }),
      'include-nested-stacks-change-set': core.getInput(
        'include-nested-stacks-change-set',
        { required: false }
      ),
      'deployment-mode': core.getInput('deployment-mode', { required: false }),
      'deployment-config': core.getInput('deployment-config', {
        required: false
      }),
      's3-bucket': core.getInput('s3-bucket', { required: false }),
      's3-prefix': core.getInput('s3-prefix', { required: false }),
      'execute-change-set-id': core.getInput('execute-change-set-id', {
        required: false
      }),
      'no-wait': core.getInput('no-wait', { required: false })
    }

    // Validate and parse inputs
    const inputs = validateAndParseInputs(rawInputs)

    // Configures proxy
    const agent = configureProxy(inputs['http-proxy'])
    if (agent) {
      clientConfiguration = {
        ...clientConfiguration,
        ...{
          requestHandler: new NodeHttpHandler({
            httpsAgent: agent
          })
        }
      }
    }

    const cfn = new CloudFormationClient({ ...clientConfiguration })

    // Delete mode
    if (inputs.mode === 'delete') {
      const timeoutMinutes = inputs['timeout-in-minutes']
      await deleteStack(
        cfn,
        inputs.name,
        typeof timeoutMinutes === 'number' ? timeoutMinutes * 60 : undefined,
        inputs['no-wait']
      )
      return
    }

    // Execute existing change set mode
    if (inputs.mode === 'execute-only') {
      // Calculate maxWaitTime for execute-only mode
      const defaultMaxWaitTime = 21000 // 5 hours 50 minutes in seconds
      const timeoutMinutes = inputs['timeout-in-minutes']
      const maxWaitTime =
        typeof timeoutMinutes === 'number'
          ? timeoutMinutes * 60
          : defaultMaxWaitTime

      const noWait = inputs['no-wait']

      // Start event monitoring for execute-only mode. Not with no-wait,
      // because the step ends right after the execution starts.
      let eventMonitor: EventMonitorImpl | undefined
      if (!noWait) {
        try {
          const eventConfig: EventMonitorConfig = {
            stackName: inputs.name,
            changeSetName: inputs['execute-change-set-id']!,
            client: cfn,
            enableColors: true,
            pollIntervalMs: 2000,
            maxPollIntervalMs: 30000
          }
          eventMonitor = new EventMonitorImpl(eventConfig)
          eventMonitor.startMonitoring().catch(err => {
            core.warning(
              `Event streaming failed: ${
                err instanceof Error ? err.message : String(err)
              }`
            )
          })
          core.debug('Event streaming started for execute-only mode')
        } catch (error) {
          core.warning(
            `Failed to start event streaming: ${
              error instanceof Error ? error.message : String(error)
            }`
          )
        }
      }

      try {
        const stackId = await executeExistingChangeSet(
          cfn,
          inputs.name,
          inputs['execute-change-set-id']!,
          maxWaitTime,
          parseBoolean(inputs['disable-rollback']),
          noWait
        )
        core.setOutput('stack-id', stackId || 'UNKNOWN')

        // Stack outputs are not final until the operation finishes
        if (stackId && !noWait) {
          const outputs = await getStackOutputs(cfn, stackId)
          for (const [key, value] of outputs) {
            core.setOutput(key, value)
          }
        }
      } finally {
        if (eventMonitor) {
          eventMonitor.stopMonitoring()
          core.debug('Event streaming stopped')
        }
      }
      return
    }

    // Setup CloudFormation Stack
    let templateBody
    let templateUrl

    if (inputs['use-previous-template']) {
      core.debug('Using the template of the existing stack')
    } else if (isUrl(inputs.template!)) {
      core.debug('Using CloudFormation Stack from Amazon S3 Bucket')
      templateUrl = inputs.template
    } else {
      core.debug('Loading CloudFormation Stack template')
      const templateFilePath = path.isAbsolute(inputs.template!)
        ? inputs.template!
        : path.join(GITHUB_WORKSPACE, inputs.template!)
      const templateContent = fs.readFileSync(templateFilePath, 'utf8')

      if (inputs['s3-bucket']) {
        core.debug('Uploading CloudFormation template to S3')
        const s3 = new S3Client({ ...clientConfiguration })
        const fileName = path.basename(templateFilePath)
        const s3Key = inputs['s3-prefix']
          ? `${inputs['s3-prefix']}/${fileName}`
          : fileName

        await s3.send(
          new PutObjectCommand({
            Bucket: inputs['s3-bucket'],
            Key: s3Key,
            Body: templateContent
          })
        )

        templateUrl = `https://${inputs['s3-bucket']}.s3.amazonaws.com/${s3Key}`
        core.info(`Template uploaded to S3: ${templateUrl}`)
      } else {
        templateBody = templateContent
      }
    }

    // CloudFormation Stack Parameter for the creation or update
    const params: CreateStackInputWithName = {
      StackName: inputs.name,
      Capabilities: inputs.capabilities as Capability[],
      RoleARN: inputs['role-arn'],
      NotificationARNs: inputs['notification-arns'],
      DisableRollback: inputs['disable-rollback'],
      TimeoutInMinutes: inputs['timeout-in-minutes'],
      TemplateBody: templateBody,
      TemplateURL: templateUrl,
      Tags: inputs.tags,
      EnableTerminationProtection: inputs['termination-protection'],
      IncludeNestedStacksChangeSet: inputs['include-nested-stacks-change-set'],
      DeploymentMode: inputs['deployment-mode'],
      UsePreviousTemplate: inputs['use-previous-template'] || undefined,
      UsePreviousParameterValues:
        inputs['use-previous-parameter-values'] || undefined,
      DeploymentConfig: inputs['deployment-config'],
      Parameters: inputs['parameter-overrides']
    }

    // Calculate maxWaitTime: use timeout-in-minutes if provided, otherwise default to 5h50m (safe for GitHub Actions 6h limit)
    const defaultMaxWaitTime = 21000 // 5 hours 50 minutes in seconds
    const timeoutMinutes = inputs['timeout-in-minutes']
    const maxWaitTime =
      typeof timeoutMinutes === 'number'
        ? timeoutMinutes * 60
        : defaultMaxWaitTime

    const changeSetName = inputs['change-set-name'] || `${params.StackName}-CS`
    const noWait = inputs['no-wait']

    // Prepare event streaming configuration (but don't start yet)
    let eventMonitor: EventMonitorImpl | undefined
    const eventConfig: EventMonitorConfig = {
      stackName: params.StackName,
      changeSetName,
      client: cfn,
      enableColors: true,
      pollIntervalMs: 2000,
      maxPollIntervalMs: 30000
    }

    try {
      const result = await deployStack(
        cfn,
        params,
        changeSetName,
        inputs['fail-on-empty-changeset'],
        inputs['no-execute-changeset'] || inputs.mode === 'create-only',
        inputs['no-delete-failed-changeset'],
        maxWaitTime,
        // Start event monitoring right before changeset execution
        () => {
          try {
            eventMonitor = new EventMonitorImpl(eventConfig)
            eventMonitor.startMonitoring().catch(err => {
              core.warning(
                `Event streaming failed: ${
                  err instanceof Error ? err.message : String(err)
                }`
              )
            })
            core.debug('Event streaming started')
          } catch (error) {
            core.warning(
              `Failed to start event streaming: ${
                error instanceof Error ? error.message : String(error)
              }`
            )
          }
        },
        noWait
      )

      core.setOutput('stack-id', result.stackId || params.StackName)

      // CreateChangeSet has no stack policy field, so apply it once the stack
      // operation has run.
      const executed =
        !inputs['no-execute-changeset'] && inputs.mode !== 'create-only'
      if (inputs['stack-policy'] && executed) {
        const policy = inputs['stack-policy']
        if (isUrl(policy)) {
          await setStackPolicy(cfn, params.StackName, { url: policy })
        } else if (policy.trimStart().startsWith('{')) {
          await setStackPolicy(cfn, params.StackName, { body: policy })
        } else {
          const policyPath = path.isAbsolute(policy)
            ? policy
            : path.join(GITHUB_WORKSPACE, policy)
          await setStackPolicy(cfn, params.StackName, {
            body: fs.readFileSync(policyPath, 'utf8')
          })
        }
      }

      // Set change set outputs when not executing
      if (result.changeSetInfo) {
        core.setOutput('change-set-id', result.changeSetInfo.changeSetId || '')
        core.setOutput(
          'change-set-name',
          result.changeSetInfo.changeSetName || ''
        )
        core.setOutput(
          'has-changes',
          result.changeSetInfo.hasChanges.toString()
        )
        core.setOutput(
          'changes-count',
          result.changeSetInfo.changesCount.toString()
        )
        core.setOutput('changes-summary', result.changeSetInfo.changesSummary)

        // Display formatted change set with colors and expandable groups
        displayChangeSet(
          result.changeSetInfo.changesSummary,
          result.changeSetInfo.changesCount,
          true // Enable colors for GitHub Actions
        )

        // Generate markdown output for PR comments
        const markdown = generateChangeSetMarkdown(
          result.changeSetInfo.changesSummary
        )
        core.setOutput('changes-markdown', markdown)
      }

      // Stack outputs are not final until the operation finishes
      if (result.stackId && !noWait) {
        const outputs = await getStackOutputs(cfn, result.stackId)
        for (const [key, value] of outputs) {
          core.setOutput(key, value)
        }
      }
    } finally {
      // Always stop event monitoring when deployment completes or fails
      if (eventMonitor) {
        eventMonitor.stopMonitoring()
        core.debug('Event streaming stopped')
      }
    }
  } catch (err) {
    if (
      err instanceof CloudFormationServiceException &&
      err.message?.includes(
        'Member must have length less than or equal to 51200'
      )
    ) {
      core.setFailed(
        'Template size exceeds CloudFormation limit (51,200 bytes). Consider using a template URL from S3 instead of inline template content.'
      )
    } else {
      // @ts-expect-error: Object is of type 'unknown'
      core.setFailed(err.message || 'Unknown error occurred')
    }

    // @ts-expect-error: Object is of type 'unknown'
    core.debug(err.stack)
  }
}

/* istanbul ignore next */
if (require.main === module) {
  run()
}

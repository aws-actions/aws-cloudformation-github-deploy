import { run, Inputs } from '../src/main'
import * as path from 'path'
import * as core from '@actions/core'
import fs, { PathLike } from 'fs'
import {
  CloudFormationClient,
  CloudFormationServiceException,
  StackStatus,
  ChangeSetStatus,
  CreateChangeSetCommand,
  DescribeChangeSetCommand,
  DeleteChangeSetCommand,
  ExecuteChangeSetCommand,
  DescribeStacksCommand,
  DeleteStackCommand,
  SetStackPolicyCommand,
  UpdateTerminationProtectionCommand,
  GetTemplateSummaryCommand
} from '@aws-sdk/client-cloudformation'
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3'
import { mockClient } from 'aws-sdk-client-mock'
import { FileHandle } from 'fs/promises'
import 'aws-sdk-client-mock-jest'
import { EventMonitorImpl } from '../src/event-streaming'

jest.mock('@actions/core')
jest.mock('fs', () => ({
  promises: {
    access: jest.fn(),
    readFile: jest.fn()
  },
  readFileSync: jest.fn()
}))
jest.mock('../src/event-streaming', () => ({
  EventMonitorImpl: jest.fn().mockImplementation(() => ({
    startMonitoring: jest.fn().mockResolvedValue(undefined),
    stopMonitoring: jest.fn(),
    isMonitoring: jest.fn().mockReturnValue(false)
  }))
}))

const oldEnv = process.env

const mockTemplate = `
AWSTemplateFormatVersion: "2010-09-09"
Metadata:
    LICENSE: MIT
Parameters:
    AdminEmail:
        Type: String
Resources:
    CFSNSSubscription:
        Type: AWS::SNS::Subscription
        Properties:
            Endpoint: !Ref AdminEmail
            Protocol: email
            TopicArn: !Ref CFSNSTopic
    CFSNSTopic:
        Type: AWS::SNS::Topic
Outputs:
    CFSNSTopicArn:
        Value: !Ref CFSNSTopic
`

const mockStackId =
  'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896'

const mockCfnClient = mockClient(CloudFormationClient)
const mockS3Client = mockClient(S3Client)

// Helper function to create complete inputs
const createInputs = (overrides: Partial<Inputs> = {}): Inputs => ({
  mode: 'create-and-execute',
  name: 'MockStack',
  template: 'template.yaml',
  capabilities: 'CAPABILITY_IAM',
  'parameter-overrides': 'AdminEmail=no-reply@amazon.com',
  'fail-on-empty-changeset': '1',
  'no-execute-changeset': '0',
  'no-delete-failed-changeset': '0',
  'disable-rollback': '0',
  'timeout-in-minutes': '',
  'notification-arns': '',
  'role-arn': '',
  tags: '',
  'termination-protection': '',
  'http-proxy': '',
  'change-set-name': '',
  'include-nested-stacks-change-set': '0',
  'deployment-mode': '',
  'deployment-config': '',
  's3-bucket': '',
  's3-prefix': '',
  'execute-change-set-id': '',
  ...overrides
})

describe('Deploy CloudFormation Stack', () => {
  beforeEach(() => {
    jest.clearAllMocks()

    process.env = { ...oldEnv }

    const inputs = createInputs()

    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    process.env = Object.assign(process.env, { GITHUB_WORKSPACE: __dirname })

    jest.spyOn(fs, 'readFileSync').mockImplementation((pathInput, encoding) => {
      const { GITHUB_WORKSPACE = '' } = process.env

      if (encoding != 'utf8') {
        throw new Error(`Wrong encoding ${encoding}`)
      }

      if (pathInput == path.join(GITHUB_WORKSPACE, 'template.yaml')) {
        return mockTemplate
      }

      throw new Error(`Unknown path ${pathInput}`)
    })

    jest
      .spyOn(fs.promises, 'readFile')
      .mockImplementation(
        (
          filePath: FileHandle | PathLike,
          options?:
            | (fs.EncodingOption & { flag?: fs.OpenMode | undefined })
            | BufferEncoding
            | null
            | undefined
        ): Promise<string> => {
          if (options == undefined || options == null) {
            throw new Error(`Provide encoding`)
          }
          if (options != 'utf8') {
            throw new Error(`Wrong encoding ${options}`)
          }

          return Promise.resolve('')
        }
      )

    mockS3Client.reset().on(PutObjectCommand).resolves({})

    mockCfnClient
      .reset()
      .on(CreateChangeSetCommand)
      .resolves({
        StackId: mockStackId
      })
      .on(CreateChangeSetCommand)
      .resolves({})
      .on(DescribeChangeSetCommand)
      .resolves({
        Status: ChangeSetStatus.CREATE_COMPLETE
      })
      .on(DeleteChangeSetCommand)
      .resolves({})
      .on(ExecuteChangeSetCommand)
      .resolves({})
      .on(DescribeStacksCommand)
      .rejectsOnce(
        new CloudFormationServiceException({
          name: 'ValidationError',
          message: 'Stack with id MockStack does not exist',
          $fault: 'client',
          $metadata: {
            attempts: 1,
            cfId: undefined,
            extendedRequestId: undefined,
            httpStatusCode: 400,
            requestId: '00000000-0000-0000-0000-000000000000',
            totalRetryDelay: 0
          }
        })
      )
      .resolves({
        Stacks: [
          {
            StackId:
              'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896',
            Tags: [],
            Outputs: [],
            StackStatusReason: '',
            CreationTime: new Date('2013-08-23T01:02:15.422Z'),
            Capabilities: [],
            StackName: 'MockStack',
            StackStatus: StackStatus.CREATE_COMPLETE
          }
        ]
      })
  })

  afterAll(() => {
    process.env = { ...oldEnv }
  })

  test('deploys the stack with template from relative path', async () => {
    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(mockCfnClient).toHaveReceivedCommandTimes(DescribeStacksCommand, 4)
    expect(mockCfnClient).toHaveReceivedCommandTimes(CreateChangeSetCommand, 1)
    expect(mockCfnClient).toHaveReceivedCommandTimes(ExecuteChangeSetCommand, 1)
    expect(core.setOutput).toHaveBeenCalledTimes(1)
    expect(core.setOutput).toHaveBeenNthCalledWith(
      1,
      'stack-id',
      'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896'
    )
  })

  test('keeps previous parameter values when use-previous-parameter-values is true', async () => {
    const inputs = createInputs({ 'use-previous-parameter-values': 'true' })
    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })
    const existing = {
      StackId: mockStackId,
      StackName: 'MockStack',
      StackStatus: StackStatus.UPDATE_COMPLETE,
      CreationTime: new Date('2013-08-23T01:02:15.422Z'),
      Parameters: [
        { ParameterKey: 'AdminEmail', ParameterValue: 'old@example.com' },
        { ParameterKey: 'InstanceType', ParameterValue: 't3.large' }
      ]
    }
    mockCfnClient
      .reset()
      .on(DescribeStacksCommand)
      .resolves({ Stacks: [existing] })
      .on(GetTemplateSummaryCommand)
      .resolves({
        Parameters: [
          { ParameterKey: 'AdminEmail' },
          { ParameterKey: 'InstanceType' }
        ]
      })
      .on(CreateChangeSetCommand)
      .resolves({ Id: 'cs-id' })
      .on(DescribeChangeSetCommand)
      .resolves({ Status: ChangeSetStatus.CREATE_COMPLETE })
      .on(ExecuteChangeSetCommand)
      .resolves({})

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(mockCfnClient).toHaveReceivedCommandWith(CreateChangeSetCommand, {
      ChangeSetType: 'UPDATE',
      Parameters: [
        {
          ParameterKey: 'AdminEmail',
          ParameterValue: 'no-reply@amazon.com'
        },
        { ParameterKey: 'InstanceType', UsePreviousValue: true }
      ]
    })
  })

  test('does not call GetTemplateSummary by default', async () => {
    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(mockCfnClient).toHaveReceivedCommandTimes(
      GetTemplateSummaryCommand,
      0
    )
  })

  test('deploys the stack with template from absolute path', async () => {
    const inputs = createInputs({
      template: `${process.env.GITHUB_WORKSPACE}/template.yaml`
    })

    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(mockCfnClient).toHaveReceivedCommandTimes(DescribeStacksCommand, 4)
    expect(mockCfnClient).toHaveReceivedCommandTimes(CreateChangeSetCommand, 1)
    expect(core.setOutput).toHaveBeenNthCalledWith(
      1,
      'stack-id',
      'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896'
    )
  })

  // This seems inappropriate, but we are adding a test for the expected behavior
  // if there is no valid reason for StackId to be empty, then the code should
  // be updated to throw an error instead of defaulting to UNKNOWN
  test('update the stack by name only, and output an UNKNOWN stack ID', async () => {
    mockCfnClient
      .reset()
      .on(DescribeStacksCommand)
      .resolvesOnce({
        Stacks: [
          {
            Tags: [],
            Outputs: [],
            StackStatusReason: '',
            CreationTime: new Date('2013-08-23T01:02:15.422Z'),
            Capabilities: [],
            StackName: 'MockStack',
            StackStatus: 'CREATE_COMPLETE'
          }
        ]
      })
      .resolves({
        Stacks: [
          {
            Tags: [],
            Outputs: [],
            StackStatusReason: '',
            CreationTime: new Date('2013-08-23T01:02:15.422Z'),
            Capabilities: [],
            StackName: 'MockStack',
            StackStatus: StackStatus.UPDATE_COMPLETE
          }
        ]
      })
      .on(CreateChangeSetCommand)
      .resolves({})
      .on(ExecuteChangeSetCommand)
      .resolves({})
      .on(DescribeChangeSetCommand)
      .resolvesOnce({ Status: ChangeSetStatus.CREATE_COMPLETE })
      .resolvesOnce({
        Status: ChangeSetStatus.CREATE_COMPLETE,
        Changes: [],
        ChangeSetId: 'test-changeset-id',
        ChangeSetName: 'MockStack-CS'
      })

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(mockCfnClient).toHaveReceivedCommandTimes(DescribeStacksCommand, 3)
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      1,
      DescribeStacksCommand,
      {
        StackName: 'MockStack'
      }
    )
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      2,
      CreateChangeSetCommand,
      {
        Capabilities: ['CAPABILITY_IAM'],
        NotificationARNs: undefined,
        Parameters: [
          {
            ParameterKey: 'AdminEmail',
            ParameterValue: 'no-reply@amazon.com'
          }
        ],
        ResourceTypes: undefined,
        RoleARN: undefined,
        RollbackConfiguration: undefined,
        StackName: 'MockStack',
        Tags: undefined,
        TemplateBody: mockTemplate,
        TemplateURL: undefined
      }
    )
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      3,
      DescribeChangeSetCommand,
      {
        ChangeSetName: 'MockStack-CS',
        StackName: 'MockStack'
      }
    )
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      5,
      ExecuteChangeSetCommand,
      {
        ChangeSetName: 'MockStack-CS',
        StackName: 'MockStack'
      }
    )
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      6,
      DescribeStacksCommand,
      {
        StackName: 'MockStack'
      }
    )
    expect(core.setOutput).toHaveBeenCalledTimes(1)
    expect(core.setOutput).toHaveBeenNthCalledWith(1, 'stack-id', 'MockStack')
  })

  test('deploys the stack with template via a proxy', async () => {
    const inputs = createInputs({
      'http-proxy': 'http://localhost:8080'
    })

    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(mockCfnClient).toHaveReceivedCommandTimes(DescribeStacksCommand, 4)
    expect(mockCfnClient).toHaveReceivedCommandTimes(CreateChangeSetCommand, 1)
    expect(mockCfnClient).toHaveReceivedCommandTimes(ExecuteChangeSetCommand, 1)
    expect(core.setOutput).toHaveBeenNthCalledWith(
      1,
      'stack-id',
      'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896'
    )
  })

  test('sets the stack outputs as action outputs', async () => {
    mockCfnClient
      .reset()
      .on(DescribeStacksCommand)
      .resolvesOnce({
        Stacks: [
          {
            StackId:
              'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896',
            Tags: [],
            Outputs: [],
            StackStatusReason: '',
            CreationTime: new Date('2013-08-23T01:02:15.422Z'),
            Capabilities: [],
            StackName: 'MockStack',
            StackStatus: 'CREATE_COMPLETE'
          }
        ]
      })
      .resolves({
        Stacks: [
          {
            StackId:
              'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896',
            Tags: [],
            Outputs: [
              {
                OutputKey: 'hello',
                OutputValue: 'world'
              },
              {
                OutputKey: 'foo',
                OutputValue: 'bar'
              }
            ],
            StackStatusReason: '',
            CreationTime: new Date('2013-08-23T01:02:15.422Z'),
            Capabilities: [],
            StackName: 'MockStack',
            StackStatus: 'UPDATE_COMPLETE'
          }
        ]
      })
      .on(CreateChangeSetCommand)
      .resolves({
        StackId: mockStackId
      })
      .on(DescribeChangeSetCommand)
      .resolvesOnce({
        Status: ChangeSetStatus.CREATE_COMPLETE
      })
      .resolvesOnce({
        Status: ChangeSetStatus.CREATE_COMPLETE,
        Changes: []
      })
      .on(ExecuteChangeSetCommand)
      .resolves({})

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(mockCfnClient).toHaveReceivedCommandTimes(DescribeStacksCommand, 4)
    expect(mockCfnClient).toHaveReceivedCommandTimes(CreateChangeSetCommand, 1)
    expect(mockCfnClient).toHaveReceivedCommandTimes(ExecuteChangeSetCommand, 1)
  }, 15000)

  test('deploys the stack with template url', async () => {
    const inputs = createInputs({
      template:
        'https://s3.amazonaws.com/templates/myTemplate.template?versionId=123ab1cdeKdOW5IH4GAcYbEngcpTJTDW'
    })

    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(mockCfnClient).toHaveReceivedCommandTimes(DescribeStacksCommand, 4)
    expect(mockCfnClient).toHaveReceivedCommandTimes(CreateChangeSetCommand, 1)
    expect(mockCfnClient).toHaveReceivedCommandTimes(ExecuteChangeSetCommand, 1)
    expect(core.setOutput).toHaveBeenNthCalledWith(
      1,
      'stack-id',
      'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896'
    )
  })

  test('deploys the stack with termination protection', async () => {
    const inputs = createInputs({
      template:
        'https://s3.amazonaws.com/templates/myTemplate.template?versionId=123ab1cdeKdOW5IH4GAcYbEngcpTJTDW',
      'fail-on-empty-changeset': '0',
      'termination-protection': '1'
    })

    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(mockCfnClient).toHaveReceivedCommandTimes(DescribeStacksCommand, 4)
    expect(mockCfnClient).toHaveReceivedCommandTimes(CreateChangeSetCommand, 1)
    expect(mockCfnClient).toHaveReceivedCommandTimes(ExecuteChangeSetCommand, 1)
    expect(core.setOutput).toHaveBeenCalledTimes(1)
    expect(core.setOutput).toHaveBeenNthCalledWith(
      1,
      'stack-id',
      'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896'
    )
    expect(mockCfnClient).toHaveReceivedCommandWith(
      UpdateTerminationProtectionCommand,
      {
        StackName:
          'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896',
        EnableTerminationProtection: true
      }
    )
  })

  test('enables termination protection with no-wait', async () => {
    const inputs = createInputs({
      'termination-protection': '1',
      'no-wait': 'true'
    })
    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(mockCfnClient).toHaveReceivedCommandTimes(ExecuteChangeSetCommand, 1)
    expect(mockCfnClient).toHaveReceivedCommandWith(
      UpdateTerminationProtectionCommand,
      { StackName: mockStackId, EnableTerminationProtection: true }
    )
    expect(core.setOutput).toHaveBeenCalledWith('stack-id', mockStackId)
  })

  test('names the action and stack when termination protection fails', async () => {
    const inputs = createInputs({ 'termination-protection': '1' })
    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })
    mockCfnClient
      .on(UpdateTerminationProtectionCommand)
      .rejects(new Error('not authorized'))

    await run()

    expect(core.setOutput).toHaveBeenCalledWith(
      'stack-id',
      expect.stringContaining('stack/myteststack')
    )
    expect(core.setFailed).toHaveBeenCalledWith(
      expect.stringMatching(
        /MockStack.*cloudformation:UpdateTerminationProtection.*not authorized/
      )
    )
  })

  test.each([
    ['the input is not set', {}, false],
    [
      'the change set is not executed',
      { 'termination-protection': '1', 'no-execute-changeset': '1' },
      false
    ],
    ['the stack exists', { 'termination-protection': '1' }, true]
  ])(
    'does not enable termination protection when %s',
    async (_, overrides, stackExists) => {
      const inputs = createInputs(overrides)
      jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
        return inputs[name]
      })
      if (stackExists) {
        mockCfnClient.on(DescribeStacksCommand).resolves({
          Stacks: [
            {
              StackId: mockStackId,
              StackName: 'MockStack',
              CreationTime: new Date('2013-08-23T01:02:15.422Z'),
              StackStatus: StackStatus.UPDATE_COMPLETE
            }
          ]
        })
      }

      await run()

      expect(core.setFailed).toHaveBeenCalledTimes(0)
      expect(mockCfnClient).toHaveReceivedCommandTimes(
        CreateChangeSetCommand,
        1
      )
      expect(mockCfnClient).not.toHaveReceivedCommand(
        UpdateTerminationProtectionCommand
      )
    }
  )

  test('deploys the stack with disabling rollback', async () => {
    const inputs = createInputs({
      template:
        'https://s3.amazonaws.com/templates/myTemplate.template?versionId=123ab1cdeKdOW5IH4GAcYbEngcpTJTDW',
      'fail-on-empty-changeset': '0',
      'disable-rollback': '1'
    })

    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(mockCfnClient).toHaveReceivedCommandTimes(DescribeStacksCommand, 4)
    expect(mockCfnClient).toHaveReceivedCommandTimes(CreateChangeSetCommand, 1)
    expect(mockCfnClient).toHaveReceivedCommandTimes(ExecuteChangeSetCommand, 1)
    expect(core.setOutput).toHaveBeenCalledTimes(1)
    expect(core.setOutput).toHaveBeenNthCalledWith(
      1,
      'stack-id',
      'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896'
    )
  })

  test('deploys the stack with Notification ARNs', async () => {
    const inputs = createInputs({
      template:
        'https://s3.amazonaws.com/templates/myTemplate.template?versionId=123ab1cdeKdOW5IH4GAcYbEngcpTJTDW',
      'fail-on-empty-changeset': '0',
      'notification-arns':
        'arn:aws:sns:us-east-2:123456789012:MyTopic,arn:aws:sns:us-east-2:123456789012:MyTopic2'
    })

    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(mockCfnClient).toHaveReceivedCommandTimes(DescribeStacksCommand, 4)
    expect(mockCfnClient).toHaveReceivedCommandTimes(CreateChangeSetCommand, 1)
    expect(mockCfnClient).toHaveReceivedCommandTimes(ExecuteChangeSetCommand, 1)
    expect(core.setOutput).toHaveBeenCalledTimes(1)
    expect(core.setOutput).toHaveBeenNthCalledWith(
      1,
      'stack-id',
      'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896'
    )
  })

  test('deploys the stack with Role ARN', async () => {
    const inputs = createInputs({
      template:
        'https://s3.amazonaws.com/templates/myTemplate.template?versionId=123ab1cdeKdOW5IH4GAcYbEngcpTJTDW',
      'fail-on-empty-changeset': '0',
      'role-arn': 'arn:aws:iam::123456789012:role/my-role'
    })

    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(mockCfnClient).toHaveReceivedCommandTimes(DescribeStacksCommand, 4)
    expect(mockCfnClient).toHaveReceivedCommandTimes(CreateChangeSetCommand, 1)
    expect(mockCfnClient).toHaveReceivedCommandTimes(ExecuteChangeSetCommand, 1)
    expect(core.setOutput).toHaveBeenCalledTimes(1)
    expect(core.setOutput).toHaveBeenNthCalledWith(
      1,
      'stack-id',
      'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896'
    )
  })

  test('deploys the stack with tags', async () => {
    const inputs = createInputs({
      template:
        'https://s3.amazonaws.com/templates/myTemplate.template?versionId=123ab1cdeKdOW5IH4GAcYbEngcpTJTDW',
      'fail-on-empty-changeset': '0',
      tags: '[{"Key":"Test","Value":"Value"}]'
    })

    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(mockCfnClient).toHaveReceivedCommandTimes(DescribeStacksCommand, 4)
    expect(mockCfnClient).toHaveReceivedCommandTimes(CreateChangeSetCommand, 1)
    expect(mockCfnClient).toHaveReceivedCommandTimes(ExecuteChangeSetCommand, 1)
    expect(core.setOutput).toHaveBeenCalledTimes(1)
    expect(core.setOutput).toHaveBeenNthCalledWith(
      1,
      'stack-id',
      'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896'
    )
  })

  test('deploys the stack with timeout', async () => {
    const inputs = createInputs({
      template:
        'https://s3.amazonaws.com/templates/myTemplate.template?versionId=123ab1cdeKdOW5IH4GAcYbEngcpTJTDW',
      'fail-on-empty-changeset': '0',
      'timeout-in-minutes': '10'
    })

    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(mockCfnClient).toHaveReceivedCommandTimes(DescribeStacksCommand, 4)
    expect(mockCfnClient).toHaveReceivedCommandTimes(CreateChangeSetCommand, 1)
    expect(mockCfnClient).toHaveReceivedCommandTimes(ExecuteChangeSetCommand, 1)
    expect(core.setOutput).toHaveBeenCalledTimes(1)
    expect(core.setOutput).toHaveBeenNthCalledWith(
      1,
      'stack-id',
      'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896'
    )
  })

  test('successfully update the stack', async () => {
    mockCfnClient
      .reset()
      .on(DescribeStacksCommand)
      .resolvesOnce({
        Stacks: [
          {
            StackId:
              'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896',
            Tags: [],
            Outputs: [],
            StackStatusReason: '',
            CreationTime: new Date('2013-08-23T01:02:15.422Z'),
            Capabilities: [],
            StackName: 'MockStack',
            StackStatus: 'CREATE_COMPLETE'
          }
        ]
      })
      .resolves({
        Stacks: [
          {
            StackId:
              'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896',
            Tags: [],
            Outputs: [],
            StackStatusReason: '',
            CreationTime: new Date('2013-08-23T01:02:15.422Z'),
            Capabilities: [],
            StackName: 'MockStack',
            StackStatus: StackStatus.UPDATE_COMPLETE
          }
        ]
      })
      .on(CreateChangeSetCommand)
      .resolves({})
      .on(ExecuteChangeSetCommand)
      .resolves({})
      .on(DescribeChangeSetCommand)
      .resolvesOnce({ Status: ChangeSetStatus.CREATE_COMPLETE })
      .resolvesOnce({
        Status: ChangeSetStatus.CREATE_COMPLETE,
        Changes: [],
        ChangeSetId: 'test-changeset-id',
        ChangeSetName: 'MockStack-CS'
      })

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(mockCfnClient).toHaveReceivedCommandTimes(DescribeStacksCommand, 4)
    expect(mockCfnClient).toHaveReceivedCommandTimes(CreateChangeSetCommand, 1)
    expect(mockCfnClient).toHaveReceivedCommandTimes(ExecuteChangeSetCommand, 1)
  })

  test('no execute change set on update the stack', async () => {
    const inputs = createInputs({
      'no-execute-changeset': '1'
    })

    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    mockCfnClient
      .reset()
      .on(DescribeStacksCommand)
      .resolves({
        Stacks: [
          {
            StackId:
              'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896',
            Tags: [],
            Outputs: [],
            StackStatusReason: '',
            CreationTime: new Date('2013-08-23T01:02:15.422Z'),
            Capabilities: [],
            StackName: 'MockStack',
            StackStatus: 'CREATE_COMPLETE'
          }
        ]
      })
      .on(CreateChangeSetCommand)
      .resolves({})
      .on(ExecuteChangeSetCommand)
      .resolves({})
      .on(DescribeChangeSetCommand)
      .resolvesOnce({ Status: ChangeSetStatus.CREATE_COMPLETE })
      .resolvesOnce({
        Status: ChangeSetStatus.CREATE_COMPLETE,
        Changes: [],
        ChangeSetId: 'test-changeset-id',
        ChangeSetName: 'MockStack-CS'
      })

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(mockCfnClient).toHaveReceivedCommandTimes(DescribeStacksCommand, 2)
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      1,
      DescribeStacksCommand,
      {
        StackName: 'MockStack'
      }
    )
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      2,
      CreateChangeSetCommand,
      {
        Capabilities: ['CAPABILITY_IAM'],
        NotificationARNs: undefined,
        Parameters: [
          {
            ParameterKey: 'AdminEmail',
            ParameterValue: 'no-reply@amazon.com'
          }
        ],
        ResourceTypes: undefined,
        RoleARN: undefined,
        RollbackConfiguration: undefined,
        StackName: 'MockStack',
        Tags: undefined,
        TemplateBody: mockTemplate,
        TemplateURL: undefined
      }
    )
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      3,
      DescribeChangeSetCommand,
      {
        ChangeSetName: 'MockStack-CS',
        StackName: 'MockStack'
      }
    )
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      5,
      DescribeStacksCommand,
      {
        StackName:
          'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896'
      }
    )
    expect(mockCfnClient).toHaveReceivedCommandTimes(CreateChangeSetCommand, 1)
    expect(mockCfnClient).toHaveReceivedCommandTimes(ExecuteChangeSetCommand, 0)
  })

  test('error is caught if CloudFormation throws an unexpected Service Exception', async () => {
    const cause = new CloudFormationServiceException({
      name: 'CloudFormationServiceException',
      $fault: 'server',
      $metadata: {
        httpStatusCode: 500
      }
    })

    mockCfnClient.reset().onAnyCommand().rejects(cause)

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(1)
    expect(mockCfnClient).toHaveReceivedCommandTimes(DescribeStacksCommand, 1)
    expect(mockCfnClient).toHaveReceivedCommandTimes(CreateChangeSetCommand, 0)
    expect(mockCfnClient).toHaveReceivedCommandTimes(ExecuteChangeSetCommand, 0)
  })

  // Oh, wicked, bad, naughty, evil Zoot!
  test('error is caught if CloudFormation acts unexpectedly', async () => {
    mockCfnClient.on(DescribeStacksCommand).resolvesOnce({})

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(1)
    expect(mockCfnClient).toHaveReceivedCommandTimes(DescribeStacksCommand, 1)
    expect(mockCfnClient).toHaveReceivedCommandTimes(CreateChangeSetCommand, 0)
    expect(mockCfnClient).toHaveReceivedCommandTimes(ExecuteChangeSetCommand, 0)
  })

  test('error is caught updating if create change fails', async () => {
    mockCfnClient
      .reset()
      .on(DescribeStacksCommand)
      .resolves({
        Stacks: [
          {
            StackId:
              'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896',
            Tags: [],
            Outputs: [],
            StackStatusReason: '',
            CreationTime: new Date('2013-08-23T01:02:15.422Z'),
            Capabilities: [],
            StackName: 'MockStack',
            StackStatus: 'CREATE_COMPLETE',
            DisableRollback: false
          }
        ]
      })
      .on(DeleteChangeSetCommand)
      .resolves({})
      .on(DescribeChangeSetCommand)
      .resolves({
        Status: ChangeSetStatus.FAILED
      })

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(1)
    expect(mockCfnClient).toHaveReceivedCommandTimes(DescribeStacksCommand, 1)
    expect(mockCfnClient).toHaveReceivedCommandTimes(CreateChangeSetCommand, 1)
    expect(mockCfnClient).toHaveReceivedCommandTimes(ExecuteChangeSetCommand, 0)
  })

  test('no error if updating fails with empty change set', async () => {
    const inputs = createInputs({
      'fail-on-empty-changeset': '0'
    })

    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    mockCfnClient
      .reset()
      .on(DescribeStacksCommand)
      .resolvesOnce({
        Stacks: [
          {
            StackId:
              'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896',
            Tags: [],
            Outputs: [],
            StackStatusReason: `The submitted information didn't contain changes`,
            CreationTime: new Date('2013-08-23T01:02:15.422Z'),
            Capabilities: [],
            StackName: 'MockStack',
            StackStatus: StackStatus.CREATE_FAILED,
            DisableRollback: false
          }
        ]
      })
      .resolves({
        Stacks: [
          {
            StackId:
              'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896',
            Tags: [],
            Outputs: [],
            StackStatusReason: `The submitted information didn't contain changes`,
            CreationTime: new Date('2013-08-23T01:02:15.422Z'),
            Capabilities: [],
            StackName: 'MockStack',
            StackStatus: StackStatus.UPDATE_ROLLBACK_COMPLETE,
            DisableRollback: false
          }
        ]
      })
      .on(DescribeChangeSetCommand)
      .resolves({
        Status: ChangeSetStatus.FAILED,
        StatusReason: "The submitted information didn't contain changes"
      })
      .on(CreateChangeSetCommand)
      .resolves({
        Id: 'arn:aws:cloudformation:us-west-2:123456789012:changeSet/my-change-set/4eca1a01-e285-xmpl-8026-9a1967bfb4b0'
      })

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(mockCfnClient).toHaveReceivedCommandTimes(DescribeStacksCommand, 2)
    expect(mockCfnClient).toHaveReceivedCommandTimes(CreateChangeSetCommand, 1)
    expect(mockCfnClient).toHaveReceivedCommandTimes(ExecuteChangeSetCommand, 0)
  })

  test('error if noFailOnEmptyChangeSet but updating fails with empty change set and unexpected error message', async () => {
    const inputs = createInputs({
      'fail-on-empty-changeset': '0'
    })

    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    mockCfnClient
      .reset()
      .on(DescribeStacksCommand)
      .resolvesOnce({
        Stacks: [
          {
            StackId:
              'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896',
            Tags: [],
            Outputs: [],
            StackStatusReason: `The submitted information didn't contain changes`,
            CreationTime: new Date('2013-08-23T01:02:15.422Z'),
            Capabilities: [],
            StackName: 'MockStack',
            StackStatus: StackStatus.CREATE_FAILED,
            DisableRollback: false
          }
        ]
      })
      .resolves({
        Stacks: [
          {
            StackId:
              'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896',
            Tags: [],
            Outputs: [],
            StackStatusReason: `The submitted information didn't contain changes`,
            CreationTime: new Date('2013-08-23T01:02:15.422Z'),
            Capabilities: [],
            StackName: 'MockStack',
            StackStatus: StackStatus.UPDATE_ROLLBACK_COMPLETE,
            DisableRollback: false
          }
        ]
      })
      .on(DescribeChangeSetCommand)
      .resolves({
        Status: ChangeSetStatus.FAILED,
        StatusReason: 'Something very odd occurred. See me after class.'
      })
      .on(CreateChangeSetCommand)
      .resolves({
        Id: 'arn:aws:cloudformation:us-west-2:123456789012:changeSet/my-change-set/4eca1a01-e285-xmpl-8026-9a1967bfb4b0'
      })

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(1)
    expect(core.setOutput).toHaveBeenCalledTimes(0)
    expect(mockCfnClient).toHaveReceivedCommandTimes(DescribeStacksCommand, 1)
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      1,
      DescribeStacksCommand,
      {
        StackName: 'MockStack'
      }
    )
    expect(mockCfnClient).toHaveReceivedCommandTimes(CreateChangeSetCommand, 1)
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      2,
      CreateChangeSetCommand,
      {
        Capabilities: ['CAPABILITY_IAM'],
        NotificationARNs: undefined,
        Parameters: [
          {
            ParameterKey: 'AdminEmail',
            ParameterValue: 'no-reply@amazon.com'
          }
        ],
        ResourceTypes: undefined,
        RoleARN: undefined,
        RollbackConfiguration: undefined,
        StackName: 'MockStack',
        Tags: undefined,
        TemplateBody: mockTemplate,
        TemplateURL: undefined
      }
    )
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      3,
      DescribeChangeSetCommand,
      {
        ChangeSetName: 'MockStack-CS',
        StackName: 'MockStack'
      }
    )
    expect(mockCfnClient).toHaveReceivedCommandTimes(ExecuteChangeSetCommand, 0)
  })

  test('error if noFailOnEmptyChangeSet but updating fails with empty change set but no reason is given', async () => {
    const inputs = createInputs({
      'fail-on-empty-changeset': '0'
    })

    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    mockCfnClient
      .reset()
      .on(DescribeStacksCommand)
      .resolvesOnce({
        Stacks: [
          {
            StackId:
              'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896',
            Tags: [],
            Outputs: [],
            StackStatusReason: `The submitted information didn't contain changes`,
            CreationTime: new Date('2013-08-23T01:02:15.422Z'),
            Capabilities: [],
            StackName: 'MockStack',
            StackStatus: StackStatus.CREATE_FAILED,
            DisableRollback: false
          }
        ]
      })
      .resolves({
        Stacks: [
          {
            StackId:
              'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896',
            Tags: [],
            Outputs: [],
            StackStatusReason: `The submitted information didn't contain changes`,
            CreationTime: new Date('2013-08-23T01:02:15.422Z'),
            Capabilities: [],
            StackName: 'MockStack',
            StackStatus: StackStatus.UPDATE_ROLLBACK_COMPLETE,
            DisableRollback: false
          }
        ]
      })
      .on(DescribeChangeSetCommand)
      .resolves({
        Status: ChangeSetStatus.FAILED
      })
      .on(CreateChangeSetCommand)
      .resolves({
        Id: 'arn:aws:cloudformation:us-west-2:123456789012:changeSet/my-change-set/4eca1a01-e285-xmpl-8026-9a1967bfb4b0'
      })

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(1)
    expect(core.setOutput).toHaveBeenCalledTimes(0)
    expect(mockCfnClient).toHaveReceivedCommandTimes(DescribeStacksCommand, 1)
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      1,
      DescribeStacksCommand,
      {
        StackName: 'MockStack'
      }
    )
    expect(mockCfnClient).toHaveReceivedCommandTimes(CreateChangeSetCommand, 1)
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      2,
      CreateChangeSetCommand,
      {
        Capabilities: ['CAPABILITY_IAM'],
        NotificationARNs: undefined,
        Parameters: [
          {
            ParameterKey: 'AdminEmail',
            ParameterValue: 'no-reply@amazon.com'
          }
        ],
        ResourceTypes: undefined,
        RoleARN: undefined,
        RollbackConfiguration: undefined,
        StackName: 'MockStack',
        Tags: undefined,
        TemplateBody: mockTemplate,
        TemplateURL: undefined
      }
    )
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      3,
      DescribeChangeSetCommand,
      {
        ChangeSetName: 'MockStack-CS',
        StackName: 'MockStack'
      }
    )
    expect(mockCfnClient).toHaveReceivedCommandTimes(ExecuteChangeSetCommand, 0)
  })

  test('no deleting change set if change set is empty', async () => {
    const inputs = createInputs({
      'fail-on-empty-changeset': '0',
      'no-delete-failed-changeset': '1'
    })

    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    mockCfnClient
      .reset()
      .on(DescribeStacksCommand)
      .resolves({
        Stacks: [
          {
            StackId:
              'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896',
            Tags: [],
            Outputs: [],
            StackStatusReason: `The submitted information didn't contain changes`,
            CreationTime: new Date('2013-08-23T01:02:15.422Z'),
            Capabilities: [],
            StackName: 'MockStack',
            StackStatus: StackStatus.UPDATE_FAILED,
            DisableRollback: false
          }
        ]
      })
      .on(DescribeChangeSetCommand)
      .resolves({
        Status: ChangeSetStatus.FAILED,
        StatusReason:
          "The submitted information didn't contain changes. Submit different information to create a change set."
      })
      .on(CreateChangeSetCommand)
      .resolves({
        Id: 'arn:aws:cloudformation:us-west-2:123456789012:changeSet/my-change-set/4eca1a01-e285-xmpl-8026-9a1967bfb4b0'
      })

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(core.setOutput).toHaveBeenCalledTimes(7)
    expect(mockCfnClient).toHaveReceivedCommandTimes(DescribeStacksCommand, 2)
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      1,
      DescribeStacksCommand,
      {
        StackName: 'MockStack'
      }
    )
    expect(mockCfnClient).toHaveReceivedCommandTimes(CreateChangeSetCommand, 1)
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      2,
      CreateChangeSetCommand,
      {
        Capabilities: ['CAPABILITY_IAM'],
        NotificationARNs: undefined,
        Parameters: [
          {
            ParameterKey: 'AdminEmail',
            ParameterValue: 'no-reply@amazon.com'
          }
        ],
        ResourceTypes: undefined,
        RoleARN: undefined,
        RollbackConfiguration: undefined,
        StackName: 'MockStack',
        Tags: undefined,
        TemplateBody: mockTemplate,
        TemplateURL: undefined
      }
    )
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      3,
      DescribeChangeSetCommand,
      {
        ChangeSetName: 'MockStack-CS',
        StackName: 'MockStack'
      }
    )
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      4,
      DescribeChangeSetCommand,
      {
        ChangeSetName: 'MockStack-CS',
        StackName: 'MockStack'
      }
    )
    expect(mockCfnClient).toHaveReceivedCommandTimes(ExecuteChangeSetCommand, 0)
    expect(mockCfnClient).toHaveReceivedCommandTimes(DeleteChangeSetCommand, 0)
  })

  test('change set is not deleted if creating change set fails', async () => {
    const inputs = createInputs({
      'no-delete-failed-changeset': '1'
    })

    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    mockCfnClient.reset()
    mockCfnClient
      .on(DescribeStacksCommand)
      .resolves({
        Stacks: [
          {
            StackId:
              'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896',
            Tags: [],
            Outputs: [],
            StackStatusReason: '',
            CreationTime: new Date('2013-08-23T01:02:15.422Z'),
            Capabilities: [],
            StackName: 'MockStack',
            StackStatus: 'CREATE_COMPLETE',
            DisableRollback: false
          }
        ]
      })
      .on(DescribeChangeSetCommand)
      .resolves({
        Status: ChangeSetStatus.FAILED,
        StatusReason: ''
      })
      .on(CreateChangeSetCommand)
      .resolves({
        Id: 'arn:aws:cloudformation:us-west-2:123456789012:changeSet/my-change-set/4eca1a01-e285-xmpl-8026-9a1967bfb4b0'
      })

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(1)
    expect(mockCfnClient).toHaveReceivedCommandTimes(DescribeStacksCommand, 1)
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      1,
      DescribeStacksCommand,
      {
        StackName: 'MockStack'
      }
    )
    expect(mockCfnClient).toHaveReceivedCommandTimes(CreateChangeSetCommand, 1)
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      2,
      CreateChangeSetCommand,
      {
        Capabilities: ['CAPABILITY_IAM'],
        NotificationARNs: undefined,
        Parameters: [
          {
            ParameterKey: 'AdminEmail',
            ParameterValue: 'no-reply@amazon.com'
          }
        ],
        ResourceTypes: undefined,
        RoleARN: undefined,
        RollbackConfiguration: undefined,
        StackName: 'MockStack',
        Tags: undefined,
        TemplateBody: mockTemplate,
        TemplateURL: undefined
      }
    )
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      3,
      DescribeChangeSetCommand,
      {
        ChangeSetName: 'MockStack-CS',
        StackName: 'MockStack'
      }
    )
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      4,
      DescribeChangeSetCommand,
      {
        ChangeSetName: 'MockStack-CS',
        StackName: 'MockStack'
      }
    )
    expect(mockCfnClient).toHaveReceivedCommandTimes(ExecuteChangeSetCommand, 0)
    expect(mockCfnClient).toHaveReceivedCommandTimes(DeleteChangeSetCommand, 0)
  })

  test('no error if updating fails with no updates to be performed', async () => {
    const inputs = createInputs({
      'fail-on-empty-changeset': '0'
    })

    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    mockCfnClient
      .reset()
      .on(DescribeStacksCommand)
      .resolves({
        Stacks: [
          {
            StackId:
              'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896',
            Tags: [],
            Outputs: [],
            StackStatusReason: '',
            CreationTime: new Date('2013-08-23T01:02:15.422Z'),
            Capabilities: [],
            StackName: 'MockStack',
            StackStatus: StackStatus.UPDATE_COMPLETE,
            DisableRollback: false
          }
        ]
      })
      .on(DescribeChangeSetCommand)
      .resolves({
        Status: ChangeSetStatus.FAILED,
        StatusReason: 'No updates are to be performed'
      })
      .on(CreateChangeSetCommand)
      .resolves({
        Id: 'arn:aws:cloudformation:us-west-2:123456789012:changeSet/my-change-set/4eca1a01-e285-xmpl-8026-9a1967bfb4b0'
      })

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(core.setOutput).toHaveBeenCalledTimes(7)
    expect(mockCfnClient).toHaveReceivedCommandTimes(DescribeStacksCommand, 2)
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      1,
      DescribeStacksCommand,
      {
        StackName: 'MockStack'
      }
    )
    expect(mockCfnClient).toHaveReceivedCommandTimes(CreateChangeSetCommand, 1)
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      2,
      CreateChangeSetCommand,
      {
        StackName: 'MockStack',
        TemplateBody: mockTemplate,
        Capabilities: ['CAPABILITY_IAM'],
        Parameters: [
          { ParameterKey: 'AdminEmail', ParameterValue: 'no-reply@amazon.com' }
        ],
        ChangeSetName: 'MockStack-CS',
        NotificationARNs: undefined,
        ResourceTypes: undefined,
        RollbackConfiguration: undefined,
        RoleARN: undefined,
        Tags: undefined,
        TemplateURL: undefined
      }
    )
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      3,
      DescribeChangeSetCommand,
      {
        ChangeSetName: 'MockStack-CS',
        StackName: 'MockStack'
      }
    )
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      4,
      DescribeChangeSetCommand,
      {
        ChangeSetName: 'MockStack-CS',
        StackName: 'MockStack'
      }
    )
    expect(mockCfnClient).toHaveReceivedCommandTimes(ExecuteChangeSetCommand, 0)
  })

  test('error is caught by core.setFailed', async () => {
    mockCfnClient.reset().on(DescribeStacksCommand).rejects(new Error())

    await run()

    expect(core.setFailed).toHaveBeenCalled()
  })

  test('deploy using a custom change-set name', async () => {
    const inputs = createInputs({
      capabilities: 'CAPABILITY_IAM, CAPABILITY_AUTO_EXPAND',
      'change-set-name': 'Build-213123123-CS',
      'fail-on-empty-changeset': '0'
    })

    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    mockCfnClient
      .reset()
      .on(DescribeStacksCommand)
      .resolves({
        Stacks: [
          {
            StackId:
              'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896',
            Tags: [],
            Outputs: [],
            StackStatusReason: '',
            CreationTime: new Date('2013-08-23T01:02:15.422Z'),
            Capabilities: [],
            StackName: 'MockStack',
            StackStatus: 'CREATE_COMPLETE'
          }
        ]
      })
      .resolves({
        Stacks: [
          {
            StackId:
              'arn:aws:cloudformation:us-east-1:123456789012:stack/myteststack/466df9e0-0dff-08e3-8e2f-5088487c4896',
            Tags: [],
            Outputs: [],
            StackStatusReason: '',
            CreationTime: new Date('2013-08-23T01:02:15.422Z'),
            Capabilities: [],
            StackName: 'MockStack',
            StackStatus: StackStatus.UPDATE_COMPLETE
          }
        ]
      })
      .on(CreateChangeSetCommand)
      .resolves({})
      .on(ExecuteChangeSetCommand)
      .resolves({})
      .on(DescribeChangeSetCommand)
      .resolves({ Status: ChangeSetStatus.CREATE_COMPLETE })

    await run()
    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(mockCfnClient).toHaveReceivedNthCommandWith(
      2,
      CreateChangeSetCommand,
      {
        StackName: 'MockStack',
        TemplateBody: mockTemplate,
        Capabilities: ['CAPABILITY_IAM', 'CAPABILITY_AUTO_EXPAND'],
        Parameters: [
          { ParameterKey: 'AdminEmail', ParameterValue: 'no-reply@amazon.com' }
        ],
        ChangeSetName: 'Build-213123123-CS',
        NotificationARNs: undefined,
        ResourceTypes: undefined,
        RollbackConfiguration: undefined,
        RoleARN: undefined,
        Tags: undefined,
        TemplateURL: undefined
      }
    )
  })

  it('delete mode deletes the stack without reading a template', async () => {
    const inputs = createInputs({ mode: 'delete', template: '' })
    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })
    const stack = {
      StackId: mockStackId,
      StackName: 'MockStack',
      CreationTime: new Date('2013-08-23T01:02:15.422Z')
    }
    mockCfnClient
      .reset()
      .on(DescribeStacksCommand)
      .resolvesOnce({ Stacks: [{ ...stack, StackStatus: 'CREATE_COMPLETE' }] })
      .resolves({ Stacks: [{ ...stack, StackStatus: 'DELETE_COMPLETE' }] })
      .on(DeleteStackCommand)
      .resolves({})

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(mockCfnClient).toHaveReceivedCommandTimes(DeleteStackCommand, 1)
    expect(mockCfnClient).not.toHaveReceivedCommand(CreateChangeSetCommand)
  })

  describe('stack-policy', () => {
    const policyJson =
      '{"Statement":[{"Effect":"Allow","Action":"Update:*","Principal":"*","Resource":"*"}]}'

    const setup = (overrides: Partial<Inputs>) => {
      const inputs = createInputs(overrides)
      jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
        return inputs[name]
      })
      const original = jest.mocked(fs.readFileSync).getMockImplementation()!
      jest
        .spyOn(fs, 'readFileSync')
        .mockImplementation((pathInput, encoding) => {
          if (pathInput == path.join(__dirname, 'policy.json')) {
            return policyJson
          }
          return original(pathInput, encoding)
        })
      mockCfnClient
        .reset()
        .on(DescribeStacksCommand)
        .resolves({
          Stacks: [
            {
              StackId: mockStackId,
              StackName: 'MockStack',
              CreationTime: new Date('2013-08-23T01:02:15.422Z'),
              StackStatus: 'UPDATE_COMPLETE'
            }
          ]
        })
        .on(CreateChangeSetCommand)
        .resolves({})
        .on(ExecuteChangeSetCommand)
        .resolves({})
        .on(DescribeChangeSetCommand)
        .resolves({ Status: ChangeSetStatus.CREATE_COMPLETE })
        .on(SetStackPolicyCommand)
        .resolves({})
    }

    it('sets the policy from a file after execution', async () => {
      setup({ 'stack-policy': 'policy.json' })
      await run()
      expect(core.setFailed).toHaveBeenCalledTimes(0)
      expect(mockCfnClient).toHaveReceivedCommandWith(SetStackPolicyCommand, {
        StackName: 'MockStack',
        StackPolicyBody: policyJson
      })
    })

    it('sets the policy from inline JSON', async () => {
      setup({ 'stack-policy': policyJson })
      await run()
      expect(mockCfnClient).toHaveReceivedCommandWith(SetStackPolicyCommand, {
        StackName: 'MockStack',
        StackPolicyBody: policyJson
      })
    })

    it('sets the policy from a URL', async () => {
      setup({ 'stack-policy': 'https://s3.amazonaws.com/b/policy.json' })
      await run()
      expect(mockCfnClient).toHaveReceivedCommandWith(SetStackPolicyCommand, {
        StackName: 'MockStack',
        StackPolicyURL: 'https://s3.amazonaws.com/b/policy.json'
      })
    })

    it('does not set the policy when the change set is not executed', async () => {
      setup({ 'stack-policy': 'policy.json', 'no-execute-changeset': '1' })
      await run()
      expect(mockCfnClient).not.toHaveReceivedCommand(SetStackPolicyCommand)
    })
  })

  it('sends no capabilities when capabilities is none', async () => {
    const inputs = createInputs({ capabilities: 'none' })
    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    mockCfnClient
      .reset()
      .on(DescribeStacksCommand)
      .resolves({
        Stacks: [
          {
            StackId: 'arn:aws:cloudformation:us-east-1:123456789012:stack/s/1',
            StackName: 'MockStack',
            CreationTime: new Date('2013-08-23T01:02:15.422Z'),
            StackStatus: 'UPDATE_COMPLETE'
          }
        ]
      })
      .on(CreateChangeSetCommand)
      .resolves({})
      .on(ExecuteChangeSetCommand)
      .resolves({})
      .on(DescribeChangeSetCommand)
      .resolves({ Status: ChangeSetStatus.CREATE_COMPLETE })

    await run()
    expect(core.setFailed).toHaveBeenCalledTimes(0)
    const calls = mockCfnClient.commandCalls(CreateChangeSetCommand)
    expect(calls).toHaveLength(1)
    expect(calls[0].args[0].input.Capabilities).toBeUndefined()
  })

  it('create-only mode creates change set without executing', async () => {
    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      const inputs = createInputs({
        mode: 'create-only'
      })
      return inputs[name]
    })

    mockCfnClient
      .reset()
      .on(DescribeStacksCommand)
      .resolves({
        Stacks: [
          {
            StackId: mockStackId,
            StackName: 'MockStack',
            StackStatus: StackStatus.CREATE_COMPLETE,
            CreationTime: new Date(),
            Tags: [],
            Outputs: []
          }
        ]
      })
      .on(CreateChangeSetCommand)
      .resolves({ Id: 'test-changeset-id' })
      .on(DescribeChangeSetCommand)
      .resolves({
        ChangeSetId: 'test-changeset-id',
        ChangeSetName: 'test-changeset',
        Status: ChangeSetStatus.CREATE_COMPLETE,
        Changes: [{ Type: 'Resource' }]
      })

    await run()
    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(mockCfnClient).toHaveReceivedCommandWith(CreateChangeSetCommand, {
      StackName: 'MockStack'
    })
    expect(mockCfnClient).not.toHaveReceivedCommand(ExecuteChangeSetCommand)
    expect(core.setOutput).toHaveBeenCalledWith(
      'change-set-id',
      'test-changeset-id'
    )
    expect(core.setOutput).toHaveBeenCalledWith('has-changes', 'true')
  })

  it('execute-only mode executes existing change set', async () => {
    const changeSetId =
      'arn:aws:cloudformation:us-east-1:123456789012:changeSet/test-cs/abc123'

    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      const inputs = createInputs({
        mode: 'execute-only',
        'execute-change-set-id': changeSetId
      })
      return inputs[name]
    })

    mockCfnClient
      .reset()
      .on(ExecuteChangeSetCommand)
      .resolves({})
      .on(DescribeStacksCommand)
      .resolves({
        Stacks: [
          {
            StackId: mockStackId,
            StackName: 'MockStack',
            StackStatus: StackStatus.UPDATE_COMPLETE,
            CreationTime: new Date(),
            Tags: [],
            Outputs: []
          }
        ]
      })

    await run()
    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(mockCfnClient).toHaveReceivedCommandWith(ExecuteChangeSetCommand, {
      ChangeSetName: changeSetId,
      StackName: 'MockStack'
    })
    expect(mockCfnClient).not.toHaveReceivedCommand(CreateChangeSetCommand)
    expect(core.setOutput).toHaveBeenCalledWith('stack-id', mockStackId)
  })

  describe('no-wait', () => {
    const inProgress = {
      StackId: mockStackId,
      StackName: 'MockStack',
      StackStatus: StackStatus.UPDATE_IN_PROGRESS,
      CreationTime: new Date(),
      Outputs: [{ OutputKey: 'Url', OutputValue: 'old' }]
    }
    const useInputs = (overrides: Partial<Inputs>) => {
      const inputs = createInputs({ 'no-wait': 'true', ...overrides })
      jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
        return inputs[name]
      })
    }

    it('executes the change set and returns without waiting', async () => {
      useInputs({})
      mockCfnClient
        .reset()
        .on(DescribeStacksCommand)
        .resolves({ Stacks: [inProgress] })
        .on(CreateChangeSetCommand)
        .resolves({ Id: 'cs-id' })
        .on(DescribeChangeSetCommand)
        .resolves({
          Status: ChangeSetStatus.CREATE_COMPLETE,
          ChangeSetId: 'cs-id',
          ChangeSetName: 'MockStack-CS',
          Changes: [{ Type: 'Resource' }]
        })
        .on(ExecuteChangeSetCommand)
        .resolves({})

      await run()

      expect(core.setFailed).toHaveBeenCalledTimes(0)
      expect(mockCfnClient).toHaveReceivedCommandTimes(
        ExecuteChangeSetCommand,
        1
      )
      // Only the lookup before the change set; nothing is polled after
      expect(mockCfnClient).toHaveReceivedCommandTimes(DescribeStacksCommand, 1)
      expect(core.setOutput).toHaveBeenCalledWith('stack-id', mockStackId)
      expect(core.setOutput).toHaveBeenCalledWith('change-set-id', 'cs-id')
      expect(core.setOutput).toHaveBeenCalledWith('has-changes', 'true')
      expect(core.setOutput).not.toHaveBeenCalledWith('Url', 'old')
      expect(core.info).toHaveBeenCalledWith(
        expect.stringContaining('no-wait is set')
      )
      expect(EventMonitorImpl).not.toHaveBeenCalled()
    })

    it('executes an existing change set without waiting', async () => {
      useInputs({
        mode: 'execute-only',
        'execute-change-set-id': 'cs-arn'
      })
      mockCfnClient
        .reset()
        .on(ExecuteChangeSetCommand)
        .resolves({})
        .on(DescribeStacksCommand)
        .resolves({ Stacks: [inProgress] })

      await run()

      expect(core.setFailed).toHaveBeenCalledTimes(0)
      expect(mockCfnClient).toHaveReceivedCommandTimes(DescribeStacksCommand, 1)
      expect(core.setOutput).toHaveBeenCalledWith('stack-id', mockStackId)
      expect(core.setOutput).not.toHaveBeenCalledWith('Url', 'old')
      expect(EventMonitorImpl).not.toHaveBeenCalled()
    })

    it('starts a delete without waiting', async () => {
      useInputs({ mode: 'delete', template: '' })
      mockCfnClient
        .reset()
        .on(DescribeStacksCommand)
        .resolves({
          Stacks: [{ ...inProgress, StackStatus: StackStatus.CREATE_COMPLETE }]
        })
        .on(DeleteStackCommand)
        .resolves({})

      await run()

      expect(core.setFailed).toHaveBeenCalledTimes(0)
      expect(mockCfnClient).toHaveReceivedCommandTimes(DeleteStackCommand, 1)
      expect(mockCfnClient).toHaveReceivedCommandTimes(DescribeStacksCommand, 1)
    })

    it.each([
      [{ 'no-execute-changeset': '1' }, "'no-wait' only applies"],
      [{ mode: 'create-only' }, "'no-wait' only applies"],
      [{ 'stack-policy': 'policy.json' }, "cannot be used with 'stack-policy'"]
    ])('fails for conflicting inputs %o', async (overrides, message) => {
      useInputs(overrides)
      mockCfnClient.reset()

      await run()

      expect(core.setFailed).toHaveBeenCalledWith(
        expect.stringContaining(message)
      )
      expect(mockCfnClient).not.toHaveReceivedCommand(CreateChangeSetCommand)
    })
  })

  it('create-only mode with empty change set', async () => {
    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      const inputs = createInputs({
        mode: 'create-only',
        'fail-on-empty-changeset': '0'
      })
      return inputs[name]
    })

    mockCfnClient
      .reset()
      .on(DescribeStacksCommand)
      .resolves({
        Stacks: [
          {
            StackId: mockStackId,
            StackName: 'MockStack',
            StackStatus: StackStatus.CREATE_COMPLETE,
            CreationTime: new Date(),
            Tags: [],
            Outputs: []
          }
        ]
      })
      .on(CreateChangeSetCommand)
      .resolves({ Id: 'test-changeset-id' })
      .on(DescribeChangeSetCommand)
      .resolves({
        Status: ChangeSetStatus.FAILED,
        StatusReason: "The submitted information didn't contain changes."
      })
      .on(DeleteChangeSetCommand)
      .resolves({})

    await run()
    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(core.setOutput).toHaveBeenCalledWith('has-changes', 'false')
    expect(core.setOutput).toHaveBeenCalledWith('changes-count', '0')
  })

  test('uploads template to S3 when s3-bucket is provided', async () => {
    const inputs = createInputs({
      's3-bucket': 'my-deploy-bucket'
    })

    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(mockS3Client).toHaveReceivedCommandTimes(PutObjectCommand, 1)
    expect(mockS3Client).toHaveReceivedCommandWith(PutObjectCommand, {
      Bucket: 'my-deploy-bucket',
      Key: 'template.yaml',
      Body: mockTemplate
    })
    expect(mockCfnClient).toHaveReceivedCommandWith(CreateChangeSetCommand, {
      StackName: 'MockStack',
      TemplateURL: 'https://my-deploy-bucket.s3.amazonaws.com/template.yaml',
      TemplateBody: undefined
    })
  })

  test('uploads template to S3 with prefix when s3-prefix is provided', async () => {
    const inputs = createInputs({
      's3-bucket': 'my-deploy-bucket',
      's3-prefix': 'cfn-templates'
    })

    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(mockS3Client).toHaveReceivedCommandTimes(PutObjectCommand, 1)
    expect(mockS3Client).toHaveReceivedCommandWith(PutObjectCommand, {
      Bucket: 'my-deploy-bucket',
      Key: 'cfn-templates/template.yaml',
      Body: mockTemplate
    })
    expect(mockCfnClient).toHaveReceivedCommandWith(CreateChangeSetCommand, {
      StackName: 'MockStack',
      TemplateURL:
        'https://my-deploy-bucket.s3.amazonaws.com/cfn-templates/template.yaml',
      TemplateBody: undefined
    })
  })

  test('does not upload to S3 when template is a URL', async () => {
    const inputs = createInputs({
      template:
        'https://s3.amazonaws.com/templates/myTemplate.template?versionId=123ab1cdeKdOW5IH4GAcYbEngcpTJTDW',
      's3-bucket': 'my-deploy-bucket'
    })

    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(mockS3Client).toHaveReceivedCommandTimes(PutObjectCommand, 0)
  })

  test.each([
    ['YAML', 'Mode: EXPRESS\nDisableRollback: false\n'],
    ['JSON', '{"Mode":"EXPRESS","DisableRollback":false}']
  ])('sends DeploymentConfig from %s deployment-config', async (_n, value) => {
    const inputs = createInputs({ 'deployment-config': value })
    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(
      mockCfnClient.commandCalls(CreateChangeSetCommand)[0].args[0].input
    ).toMatchObject({
      DeploymentConfig: { Mode: 'EXPRESS', DisableRollback: false }
    })
  })

  test.each(['', '   ', '{}'])(
    'omits DeploymentConfig when deployment-config is %j',
    async value => {
      const inputs = createInputs({ 'deployment-config': value })
      jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
        return inputs[name]
      })

      await run()

      expect(core.setFailed).toHaveBeenCalledTimes(0)
      const calls = mockCfnClient.commandCalls(CreateChangeSetCommand)
      expect(calls.length).toBeGreaterThan(0)
      expect(calls[0].args[0].input).not.toHaveProperty('DeploymentConfig')
    }
  )

  test.each([
    [
      'Mode: EXPRESS\nFoo: bar',
      "Invalid deployment-config: unknown key(s) 'Foo'"
    ],
    ['Mode: FAST', 'Invalid deployment-config: Mode:'],
    ['Mode: [', 'Invalid deployment-config: not valid YAML or JSON'],
    ['just text', 'Invalid deployment-config:'],
    [
      'Mode: EXPRESS',
      'Invalid deployment-config: Mode EXPRESS disables rollback by default; set DisableRollback to true or false explicitly'
    ],
    ['DisableRollback: yes', 'Invalid deployment-config: DisableRollback:'],
    [
      '{"DisableRollback":"true"}',
      'Invalid deployment-config: DisableRollback:'
    ]
  ])('fails on invalid deployment-config %j', async (value, message) => {
    const inputs = createInputs({ 'deployment-config': value })
    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    await run()

    expect(core.setFailed).toHaveBeenCalledWith(
      expect.stringContaining(message)
    )
    expect(mockCfnClient).toHaveReceivedCommandTimes(CreateChangeSetCommand, 0)
  })

  test.each([
    [
      'Mode: EXPRESS\nDisableRollback: true',
      { Mode: 'EXPRESS', DisableRollback: true }
    ],
    [
      'Mode: STANDARD\nDisableRollback: true',
      { Mode: 'STANDARD', DisableRollback: true }
    ],
    ['DisableRollback: false', { DisableRollback: false }]
  ])('sends %j through unchanged', async (value, expected) => {
    const inputs = createInputs({ 'deployment-config': value })
    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
    expect(
      mockCfnClient.commandCalls(CreateChangeSetCommand)[0].args[0].input
    ).toMatchObject({ DeploymentConfig: expected })
  })

  test('fails when DisableRollback false conflicts with disable-rollback true', async () => {
    const inputs = createInputs({
      'deployment-config': 'Mode: EXPRESS\nDisableRollback: false',
      'disable-rollback': 'true'
    })
    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    await run()

    expect(core.setFailed).toHaveBeenCalledWith(
      expect.stringContaining(
        'Conflicting rollback settings: disable-rollback is true but deployment-config DisableRollback is false; remove one or make them match'
      )
    )
    expect(mockCfnClient).toHaveReceivedCommandTimes(CreateChangeSetCommand, 0)
  })

  test('allows matching disable-rollback true and DisableRollback true', async () => {
    const inputs = createInputs({
      'deployment-config': 'DisableRollback: true',
      'disable-rollback': 'true'
    })
    jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
      return inputs[name]
    })

    await run()

    expect(core.setFailed).toHaveBeenCalledTimes(0)
  })

  describe('disable-rollback on ExecuteChangeSet', () => {
    const executeInput = () =>
      mockCfnClient.commandCalls(ExecuteChangeSetCommand)[0].args[0].input

    test('create-and-execute sends DisableRollback when true', async () => {
      const inputs = createInputs({ 'disable-rollback': 'true' })
      jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
        return inputs[name]
      })

      await run()

      expect(core.setFailed).toHaveBeenCalledTimes(0)
      expect(executeInput()).toMatchObject({ DisableRollback: true })
    })

    test.each(['false', '0', ''])(
      'create-and-execute omits DisableRollback when disable-rollback is %j',
      async value => {
        const inputs = createInputs({ 'disable-rollback': value })
        jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
          return inputs[name]
        })

        await run()

        expect(core.setFailed).toHaveBeenCalledTimes(0)
        expect(executeInput()).not.toHaveProperty('DisableRollback')
      }
    )

    test.each([
      ['true', true],
      ['false', false]
    ])('execute-only with disable-rollback %s', async (value, expectSent) => {
      const inputs = createInputs({
        mode: 'execute-only',
        'execute-change-set-id': 'test-cs-id',
        'disable-rollback': value
      })
      jest.spyOn(core, 'getInput').mockImplementation((name: string) => {
        return inputs[name]
      })
      mockCfnClient
        .reset()
        .on(ExecuteChangeSetCommand)
        .resolves({})
        .on(DescribeStacksCommand)
        .resolves({
          Stacks: [
            {
              StackId: mockStackId,
              StackName: 'MockStack',
              StackStatus: StackStatus.CREATE_COMPLETE,
              CreationTime: new Date(),
              Tags: [],
              Outputs: []
            }
          ]
        })

      await run()

      expect(core.setFailed).toHaveBeenCalledTimes(0)
      if (expectSent) {
        expect(executeInput()).toMatchObject({ DisableRollback: true })
      } else {
        expect(executeInput()).not.toHaveProperty('DisableRollback')
      }
    })
  })
})

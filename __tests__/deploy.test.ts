import {
  CloudFormationClient,
  CloudFormationServiceException,
  DescribeStacksCommand,
  DescribeChangeSetCommand,
  DescribeEventsCommand,
  CreateChangeSetCommand,
  DeleteChangeSetCommand,
  DeleteStackCommand,
  ExecuteChangeSetCommand,
  GetTemplateSummaryCommand,
  StackStatus,
  ChangeSetStatus,
  Stack
} from '@aws-sdk/client-cloudformation'
import { mockClient } from 'aws-sdk-client-mock'
import {
  waitUntilStackOperationComplete,
  updateStack,
  deployStack,
  executeExistingChangeSet,
  deleteStack
} from '../src/deploy'
import * as core from '@actions/core'

jest.mock('@actions/core', () => ({
  ...jest.requireActual('@actions/core'),
  info: jest.fn(),
  warning: jest.fn(),
  setOutput: jest.fn(),
  setFailed: jest.fn(),
  debug: jest.fn()
}))

const mockCfnClient = mockClient(CloudFormationClient)
const cfn = new CloudFormationClient({ region: 'us-east-1' })

describe('Deploy error scenarios', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockCfnClient.reset()
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
    jest.restoreAllMocks()
  })

  describe('waitUntilStackOperationComplete', () => {
    it('throws error on CREATE_FAILED status', async () => {
      mockCfnClient.on(DescribeStacksCommand).resolves({
        Stacks: [
          {
            StackName: 'TestStack',
            StackStatus: StackStatus.CREATE_FAILED,
            CreationTime: new Date()
          }
        ]
      })

      await expect(
        waitUntilStackOperationComplete(
          { client: cfn, maxWaitTime: 60, minDelay: 1 },
          { StackName: 'TestStack' }
        )
      ).rejects.toThrow('Stack operation failed with status: CREATE_FAILED')
    })

    it('throws error on UPDATE_ROLLBACK_COMPLETE status', async () => {
      mockCfnClient.on(DescribeStacksCommand).resolves({
        Stacks: [
          {
            StackName: 'TestStack',
            StackStatus: StackStatus.UPDATE_ROLLBACK_COMPLETE,
            CreationTime: new Date()
          }
        ]
      })

      await expect(
        waitUntilStackOperationComplete(
          { client: cfn, maxWaitTime: 60, minDelay: 1 },
          { StackName: 'TestStack' }
        )
      ).rejects.toThrow(
        'Stack operation failed with status: UPDATE_ROLLBACK_COMPLETE'
      )
    })

    it('throws error on ROLLBACK_FAILED status', async () => {
      mockCfnClient.on(DescribeStacksCommand).resolves({
        Stacks: [
          {
            StackName: 'TestStack',
            StackStatus: StackStatus.ROLLBACK_FAILED,
            CreationTime: new Date()
          }
        ]
      })

      await expect(
        waitUntilStackOperationComplete(
          { client: cfn, maxWaitTime: 60, minDelay: 1 },
          { StackName: 'TestStack' }
        )
      ).rejects.toThrow('Stack operation failed with status: ROLLBACK_FAILED')
    })

    it('throws error on UPDATE_FAILED status', async () => {
      mockCfnClient.on(DescribeStacksCommand).resolves({
        Stacks: [
          {
            StackName: 'TestStack',
            StackStatus: StackStatus.UPDATE_FAILED,
            CreationTime: new Date()
          }
        ]
      })

      await expect(
        waitUntilStackOperationComplete(
          { client: cfn, maxWaitTime: 60, minDelay: 1 },
          { StackName: 'TestStack' }
        )
      ).rejects.toThrow('Stack operation failed with status: UPDATE_FAILED')
    })

    it('throws error on DELETE_FAILED status', async () => {
      mockCfnClient.on(DescribeStacksCommand).resolves({
        Stacks: [
          {
            StackName: 'TestStack',
            StackStatus: StackStatus.DELETE_FAILED,
            CreationTime: new Date()
          }
        ]
      })

      await expect(
        waitUntilStackOperationComplete(
          { client: cfn, maxWaitTime: 60, minDelay: 1 },
          { StackName: 'TestStack' }
        )
      ).rejects.toThrow('Stack operation failed with status: DELETE_FAILED')
    })

    it('throws error on ROLLBACK_COMPLETE status', async () => {
      mockCfnClient.on(DescribeStacksCommand).resolves({
        Stacks: [
          {
            StackName: 'TestStack',
            StackStatus: StackStatus.ROLLBACK_COMPLETE,
            CreationTime: new Date()
          }
        ]
      })

      await expect(
        waitUntilStackOperationComplete(
          { client: cfn, maxWaitTime: 60, minDelay: 1 },
          { StackName: 'TestStack' }
        )
      ).rejects.toThrow('Stack operation failed with status: ROLLBACK_COMPLETE')
    })

    it('throws error on UPDATE_ROLLBACK_FAILED status', async () => {
      mockCfnClient.on(DescribeStacksCommand).resolves({
        Stacks: [
          {
            StackName: 'TestStack',
            StackStatus: StackStatus.UPDATE_ROLLBACK_FAILED,
            CreationTime: new Date()
          }
        ]
      })

      await expect(
        waitUntilStackOperationComplete(
          { client: cfn, maxWaitTime: 60, minDelay: 1 },
          { StackName: 'TestStack' }
        )
      ).rejects.toThrow(
        'Stack operation failed with status: UPDATE_ROLLBACK_FAILED'
      )
    })

    it('throws error on IMPORT_ROLLBACK_COMPLETE status', async () => {
      mockCfnClient.on(DescribeStacksCommand).resolves({
        Stacks: [
          {
            StackName: 'TestStack',
            StackStatus: StackStatus.IMPORT_ROLLBACK_COMPLETE,
            CreationTime: new Date()
          }
        ]
      })

      await expect(
        waitUntilStackOperationComplete(
          { client: cfn, maxWaitTime: 60, minDelay: 1 },
          { StackName: 'TestStack' }
        )
      ).rejects.toThrow(
        'Stack operation failed with status: IMPORT_ROLLBACK_COMPLETE'
      )
    })

    it('throws error on IMPORT_ROLLBACK_FAILED status', async () => {
      mockCfnClient.on(DescribeStacksCommand).resolves({
        Stacks: [
          {
            StackName: 'TestStack',
            StackStatus: StackStatus.IMPORT_ROLLBACK_FAILED,
            CreationTime: new Date()
          }
        ]
      })

      await expect(
        waitUntilStackOperationComplete(
          { client: cfn, maxWaitTime: 60, minDelay: 1 },
          { StackName: 'TestStack' }
        )
      ).rejects.toThrow(
        'Stack operation failed with status: IMPORT_ROLLBACK_FAILED'
      )
    })

    it('throws stack does not exist error', async () => {
      mockCfnClient
        .on(DescribeStacksCommand)
        .rejects(new Error('Stack with id TestStack does not exist'))

      await expect(
        waitUntilStackOperationComplete(
          { client: cfn, maxWaitTime: 60, minDelay: 1 },
          { StackName: 'TestStack' }
        )
      ).rejects.toThrow('Stack TestStack does not exist')
    })

    it('waits for in-progress stack and succeeds', async () => {
      let callCount = 0
      mockCfnClient.on(DescribeStacksCommand).callsFake(() => {
        callCount++
        if (callCount === 1) {
          return {
            Stacks: [
              {
                StackName: 'TestStack',
                StackStatus: StackStatus.CREATE_IN_PROGRESS,
                CreationTime: new Date()
              }
            ]
          }
        }
        return {
          Stacks: [
            {
              StackName: 'TestStack',
              StackStatus: StackStatus.CREATE_COMPLETE,
              CreationTime: new Date()
            }
          ]
        }
      })

      const promise = waitUntilStackOperationComplete(
        { client: cfn, maxWaitTime: 60, minDelay: 1 },
        { StackName: 'TestStack' }
      )

      // Advance timers to trigger the wait
      await jest.advanceTimersByTimeAsync(1500)

      await expect(promise).resolves.toBeUndefined()
      expect(callCount).toBe(2)
    })

    it('throws error when stack not found in response', async () => {
      mockCfnClient.on(DescribeStacksCommand).resolves({
        Stacks: []
      })

      await expect(
        waitUntilStackOperationComplete(
          { client: cfn, maxWaitTime: 60, minDelay: 1 },
          { StackName: 'TestStack' }
        )
      ).rejects.toThrow('Stack TestStack not found')
    })
  })

  describe('updateStack with validation errors', () => {
    it('includes validation error details when change set fails', async () => {
      const mockStack = {
        StackId: 'test-stack-id',
        StackName: 'TestStack',
        StackStatus: StackStatus.CREATE_COMPLETE,
        CreationTime: new Date()
      }

      mockCfnClient
        .on(CreateChangeSetCommand)
        .resolves({ Id: 'test-cs-id' })
        .on(DescribeStacksCommand)
        .resolves({ Stacks: [mockStack] })
        .on(DescribeChangeSetCommand)
        .resolves({
          ChangeSetId: 'test-cs-id',
          Status: ChangeSetStatus.FAILED,
          ExecutionStatus: 'UNAVAILABLE',
          StatusReason: 'Validation failed'
        })
        .on(DescribeEventsCommand)
        .resolves({
          OperationEvents: [
            {
              EventType: 'VALIDATION_ERROR',
              ValidationPath: '/Resources/MyResource',
              ValidationStatusReason: 'Invalid property value'
            }
          ]
        })

      await expect(
        updateStack(
          cfn,
          mockStack,
          {
            StackName: 'TestStack',
            ChangeSetName: 'test-cs',
            ChangeSetType: 'UPDATE'
          },
          true,
          false,
          false
        )
      ).rejects.toThrow('Validation errors')
    })

    it('handles error when fetching validation events fails', async () => {
      const mockStack = {
        StackId: 'test-stack-id',
        StackName: 'TestStack',
        StackStatus: StackStatus.CREATE_COMPLETE,
        CreationTime: new Date()
      }

      mockCfnClient
        .on(CreateChangeSetCommand)
        .resolves({ Id: 'test-cs-id' })
        .on(DescribeStacksCommand)
        .resolves({ Stacks: [mockStack] })
        .on(DescribeChangeSetCommand)
        .resolves({
          ChangeSetId: 'test-cs-id',
          Status: ChangeSetStatus.FAILED,
          ExecutionStatus: 'UNAVAILABLE',
          StatusReason: 'Validation failed'
        })
        .on(DescribeEventsCommand)
        .rejects(new Error('Access denied'))

      await expect(
        updateStack(
          cfn,
          mockStack,
          {
            StackName: 'TestStack',
            ChangeSetName: 'test-cs',
            ChangeSetType: 'UPDATE'
          },
          true,
          false,
          false
        )
      ).rejects.toThrow('Failed to create Change Set')

      expect(core.info).toHaveBeenCalledWith(
        expect.stringContaining('Failed to get validation event details')
      )
    })
  })

  describe('no-wait', () => {
    it('returns the new stack ID from the change set after execution starts', async () => {
      const onReady = jest.fn()
      mockCfnClient
        .on(CreateChangeSetCommand)
        .resolves({ Id: 'cs-id', StackId: 'new-stack-id' })
        .on(DescribeChangeSetCommand)
        .resolves({
          Status: ChangeSetStatus.CREATE_COMPLETE,
          ChangeSetId: 'cs-id',
          Changes: [{ Type: 'Resource' }]
        })
        .on(ExecuteChangeSetCommand)
        .resolves({})

      const result = await updateStack(
        cfn,
        { StackId: undefined } as Stack,
        {
          StackName: 'TestStack',
          ChangeSetName: 'cs',
          ChangeSetType: 'CREATE'
        },
        true,
        false,
        false,
        60,
        onReady,
        false,
        true
      )

      expect(result.stackId).toBe('new-stack-id')
      expect(result.changeSetInfo?.hasChanges).toBe(true)
      expect(onReady).not.toHaveBeenCalled()
      expect(mockCfnClient.commandCalls(DescribeStacksCommand)).toHaveLength(0)
      expect(mockCfnClient.commandCalls(ExecuteChangeSetCommand)).toHaveLength(
        1
      )
    })

    it('executes an existing change set without waiting', async () => {
      mockCfnClient
        .on(ExecuteChangeSetCommand)
        .resolves({})
        .on(DescribeStacksCommand)
        .resolves({
          Stacks: [
            {
              StackName: 'TestStack',
              StackId: 'test-stack-id',
              StackStatus: StackStatus.UPDATE_IN_PROGRESS,
              CreationTime: new Date()
            }
          ]
        })

      const stackId = await executeExistingChangeSet(
        cfn,
        'TestStack',
        'cs-arn',
        60,
        false,
        true
      )

      expect(stackId).toBe('test-stack-id')
      expect(mockCfnClient.commandCalls(DescribeStacksCommand)).toHaveLength(1)
    })
  })

  describe('change set cleanup', () => {
    const mockStack = {
      StackId: 'test-stack-id',
      StackName: 'TestStack',
      StackStatus: StackStatus.CREATE_COMPLETE,
      CreationTime: new Date()
    }
    const csParams = {
      StackName: 'TestStack',
      ChangeSetName: 'test-cs',
      ChangeSetType: 'UPDATE' as const
    }
    const validationError = () =>
      Object.assign(new Error('Throttled'), { name: 'ValidationError' })

    it('waits for the failed change set to be deleted', async () => {
      let deleted = false
      mockCfnClient
        .on(CreateChangeSetCommand)
        .resolves({ Id: 'test-cs-id' })
        .on(DescribeChangeSetCommand)
        .resolves({ Status: ChangeSetStatus.FAILED, StatusReason: 'Bad' })
        .on(DeleteChangeSetCommand)
        .callsFake(async () => {
          await Promise.resolve()
          deleted = true
          return {}
        })

      await expect(
        updateStack(cfn, mockStack, csParams, true, false, false)
      ).rejects.toThrow('Failed to create Change Set: Bad')
      expect(deleted).toBe(true)
      expect(
        mockCfnClient.commandCalls(DeleteChangeSetCommand)[0].args[0].input
      ).toEqual({ ChangeSetName: 'test-cs', StackName: 'TestStack' })
    })

    it('keeps the change set failure when the delete fails', async () => {
      mockCfnClient
        .on(CreateChangeSetCommand)
        .resolves({ Id: 'test-cs-id' })
        .on(DescribeChangeSetCommand)
        .resolves({ Status: ChangeSetStatus.FAILED, StatusReason: 'Bad' })
        .on(DeleteChangeSetCommand)
        .rejects(new Error('Access denied'))

      await expect(
        updateStack(cfn, mockStack, csParams, true, false, false)
      ).rejects.toThrow('Failed to create Change Set: Bad')
      expect(core.warning).toHaveBeenCalledWith(
        'Failed to delete change set test-cs: Access denied'
      )
    })

    it('still succeeds on an empty change set when the delete fails', async () => {
      mockCfnClient
        .on(CreateChangeSetCommand)
        .resolves({ Id: 'test-cs-id' })
        .on(DescribeChangeSetCommand)
        .resolves({
          Status: ChangeSetStatus.FAILED,
          StatusReason: "The submitted information didn't contain changes"
        })
        .on(DeleteChangeSetCommand)
        .rejects(new Error('Access denied'))

      const result = await updateStack(
        cfn,
        mockStack,
        csParams,
        false,
        false,
        false
      )
      expect(result.stackId).toBe('test-stack-id')
      expect(core.warning).toHaveBeenCalledWith(
        'Failed to delete change set test-cs: Access denied'
      )
    })

    it('fails instead of succeeding when the waiter fails on a change set that did not fail', async () => {
      mockCfnClient
        .on(CreateChangeSetCommand)
        .resolves({ Id: 'test-cs-id' })
        .on(DescribeChangeSetCommand)
        .rejectsOnce(validationError())
        .resolves({ Status: ChangeSetStatus.CREATE_COMPLETE })
        .on(DeleteChangeSetCommand)
        .resolves({})

      await expect(
        updateStack(cfn, mockStack, csParams, true, false, false)
      ).rejects.toThrow(
        'Change set test-cs was not executed: creation did not complete (status: CREATE_COMPLETE)'
      )
      expect(mockCfnClient.commandCalls(ExecuteChangeSetCommand)).toHaveLength(
        0
      )
      expect(mockCfnClient.commandCalls(DeleteChangeSetCommand)).toHaveLength(1)
    })

    it('keeps the unfinished change set when no-delete-failed-changeset is set', async () => {
      mockCfnClient
        .on(CreateChangeSetCommand)
        .resolves({ Id: 'test-cs-id' })
        .on(DescribeChangeSetCommand)
        .rejectsOnce(validationError())
        .resolves({
          Status: ChangeSetStatus.CREATE_IN_PROGRESS,
          StatusReason: 'Still going'
        })

      await expect(
        updateStack(cfn, mockStack, csParams, true, false, true)
      ).rejects.toThrow(
        'creation did not complete (status: CREATE_IN_PROGRESS, reason: Still going)'
      )
      expect(mockCfnClient.commandCalls(DeleteChangeSetCommand)).toHaveLength(0)
    })

    it('still cleans up when reading the change set details fails', async () => {
      mockCfnClient
        .on(CreateChangeSetCommand)
        .resolves({ Id: 'test-cs-id' })
        .on(DescribeChangeSetCommand)
        .rejectsOnce(validationError())
        .rejectsOnce(new Error('Rate exceeded'))
        .resolves({ Status: ChangeSetStatus.FAILED, StatusReason: 'Bad' })
        .on(DeleteChangeSetCommand)
        .resolves({})

      await expect(
        updateStack(cfn, mockStack, csParams, true, false, false)
      ).rejects.toThrow('Failed to create Change Set: Bad')
      expect(mockCfnClient.commandCalls(DeleteChangeSetCommand)).toHaveLength(1)
    })
  })

  describe('Timeout handling', () => {
    it('should timeout after maxWaitTime', async () => {
      const realDateNow = Date.now
      const realSetTimeout = global.setTimeout
      let mockTime = 1000000
      Date.now = jest.fn(() => mockTime)
      // Mock setTimeout to resolve immediately
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ;(global.setTimeout as any) = jest.fn((cb: () => void) => {
        cb()
        return 0 as unknown as NodeJS.Timeout
      })

      mockCfnClient.on(DescribeStacksCommand).callsFake(() => {
        // Advance mock time by 2 seconds each call
        mockTime += 2000
        return {
          Stacks: [
            {
              StackName: 'TestStack',
              StackStatus: StackStatus.CREATE_IN_PROGRESS,
              CreationTime: new Date()
            }
          ]
        }
      })

      await expect(
        waitUntilStackOperationComplete(
          { client: cfn, maxWaitTime: 1, minDelay: 0 },
          { StackName: 'TestStack' }
        )
      ).rejects.toThrow('Timeout after 1 seconds')

      Date.now = realDateNow
      global.setTimeout = realSetTimeout
    })

    it('should handle timeout gracefully in executeExistingChangeSet', async () => {
      const realDateNow = Date.now
      const realSetTimeout = global.setTimeout
      let mockTime = 1000000
      Date.now = jest.fn(() => mockTime)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ;(global.setTimeout as any) = jest.fn((cb: () => void) => {
        cb()
        return 0 as unknown as NodeJS.Timeout
      })

      mockCfnClient
        .on(ExecuteChangeSetCommand)
        .resolves({})
        .on(DescribeStacksCommand)
        .callsFake(() => {
          mockTime += 2000
          return {
            Stacks: [
              {
                StackName: 'TestStack',
                StackId: 'test-stack-id',
                StackStatus: StackStatus.UPDATE_IN_PROGRESS,
                CreationTime: new Date()
              }
            ]
          }
        })

      const result = await executeExistingChangeSet(
        cfn,
        'TestStack',
        'test-cs-id',
        1 // 1 second timeout
      )

      expect(core.warning).toHaveBeenCalledWith(
        expect.stringContaining('Stack operation exceeded')
      )
      expect(core.warning).toHaveBeenCalledWith(
        expect.stringContaining('TestStack')
      )
      expect(result).toBe('test-stack-id')

      Date.now = realDateNow
      global.setTimeout = realSetTimeout
    })

    it('should handle timeout gracefully in updateStack', async () => {
      const realDateNow = Date.now
      const realSetTimeout = global.setTimeout
      let mockTime = 1000000
      Date.now = jest.fn(() => mockTime)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ;(global.setTimeout as any) = jest.fn((cb: () => void) => {
        cb()
        return 0 as unknown as NodeJS.Timeout
      })

      mockCfnClient
        .on(CreateChangeSetCommand)
        .resolves({ Id: 'test-cs-id' })
        .on(DescribeChangeSetCommand)
        .resolves({
          Status: ChangeSetStatus.CREATE_COMPLETE,
          Changes: []
        })
        .on(ExecuteChangeSetCommand)
        .resolves({})
        .on(DescribeStacksCommand)
        .callsFake(() => {
          mockTime += 2000
          return {
            Stacks: [
              {
                StackName: 'TestStack',
                StackId: 'test-stack-id',
                StackStatus: StackStatus.UPDATE_IN_PROGRESS,
                CreationTime: new Date()
              }
            ]
          }
        })

      const result = await updateStack(
        cfn,
        { StackId: 'test-stack-id', StackName: 'TestStack' } as Stack,
        {
          StackName: 'TestStack',
          ChangeSetName: 'test-cs',
          ChangeSetType: 'UPDATE'
        },
        false,
        false, // Execute the change set
        false,
        1 // 1 second timeout
      )

      expect(core.warning).toHaveBeenCalledWith(
        expect.stringContaining('Stack operation exceeded')
      )
      expect(core.warning).toHaveBeenCalledWith(
        expect.stringContaining('TestStack')
      )
      expect(result.stackId).toBe('test-stack-id')

      Date.now = realDateNow
      global.setTimeout = realSetTimeout
    })

    it('should accept custom maxWaitTime parameter', async () => {
      mockCfnClient
        .on(CreateChangeSetCommand)
        .resolves({ Id: 'test-cs-id' })
        .on(DescribeChangeSetCommand)
        .resolves({
          Status: ChangeSetStatus.CREATE_COMPLETE,
          Changes: []
        })
        .on(DescribeStacksCommand)
        .resolves({
          Stacks: [
            {
              StackName: 'TestStack',
              StackId: 'test-stack-id',
              StackStatus: StackStatus.CREATE_COMPLETE,
              CreationTime: new Date()
            }
          ]
        })

      const result = await updateStack(
        cfn,
        { StackId: 'test-stack-id', StackName: 'TestStack' } as Stack,
        {
          StackName: 'TestStack',
          ChangeSetName: 'test-cs',
          ChangeSetType: 'UPDATE'
        },
        false,
        true, // noExecuteChangeSet - skip execution
        false,
        300 // Custom maxWaitTime
      )

      expect(result.stackId).toBe('test-stack-id')
    })
  })

  describe('deleteStack', () => {
    const existing = (extra: Partial<Stack> = {}): Stack => ({
      StackName: 'TestStack',
      StackId: 'test-stack-id',
      StackStatus: StackStatus.CREATE_COMPLETE,
      CreationTime: new Date(),
      ...extra
    })

    it('does nothing when the stack does not exist', async () => {
      const notFound = new CloudFormationServiceException({
        name: 'ValidationError',
        $fault: 'client',
        $metadata: { httpStatusCode: 400 },
        message: 'Stack with id TestStack does not exist'
      })
      notFound.name = 'ValidationError'
      mockCfnClient.on(DescribeStacksCommand).rejects(notFound)

      await deleteStack(cfn, 'TestStack', 60)

      expect(mockCfnClient.commandCalls(DeleteStackCommand)).toHaveLength(0)
    })

    it('fails without deleting when termination protection is enabled', async () => {
      mockCfnClient.on(DescribeStacksCommand).resolves({
        Stacks: [existing({ EnableTerminationProtection: true })]
      })

      await expect(deleteStack(cfn, 'TestStack', 60)).rejects.toThrow(
        'termination protection'
      )
      expect(mockCfnClient.commandCalls(DeleteStackCommand)).toHaveLength(0)
    })

    it('deletes the stack and waits for completion', async () => {
      mockCfnClient
        .on(DescribeStacksCommand)
        .resolvesOnce({ Stacks: [existing()] })
        .resolves({
          Stacks: [existing({ StackStatus: StackStatus.DELETE_COMPLETE })]
        })
      mockCfnClient.on(DeleteStackCommand).resolves({})

      await deleteStack(cfn, 'TestStack', 60)

      expect(mockCfnClient.commandCalls(DeleteStackCommand)).toHaveLength(1)
      expect(
        mockCfnClient.commandCalls(DeleteStackCommand)[0].args[0].input
          .StackName
      ).toBe('test-stack-id')
    })

    it('returns after DeleteStack with no-wait', async () => {
      mockCfnClient.on(DescribeStacksCommand).resolves({ Stacks: [existing()] })
      mockCfnClient.on(DeleteStackCommand).resolves({})

      await deleteStack(cfn, 'TestStack', 60, true)

      expect(mockCfnClient.commandCalls(DeleteStackCommand)).toHaveLength(1)
      expect(mockCfnClient.commandCalls(DescribeStacksCommand)).toHaveLength(1)
      expect(core.info).toHaveBeenCalledWith(
        expect.stringContaining('no-wait is set')
      )
    })

    it('fails when the deletion fails', async () => {
      mockCfnClient
        .on(DescribeStacksCommand)
        .resolvesOnce({ Stacks: [existing()] })
        .resolves({
          Stacks: [existing({ StackStatus: StackStatus.DELETE_FAILED })]
        })
      mockCfnClient.on(DeleteStackCommand).resolves({})

      await expect(deleteStack(cfn, 'TestStack', 60)).rejects.toThrow(
        'Stack deletion failed'
      )
    })
  })

  describe('deployStack', () => {
    it('deletes and recreates stack in ROLLBACK_COMPLETE state', async () => {
      // First call: getStack returns ROLLBACK_COMPLETE
      // Second call: waitUntilStackDeleteComplete sees DELETE_COMPLETE
      // Third call: waitUntilStackOperationComplete after execute
      mockCfnClient
        .on(DescribeStacksCommand)
        .resolvesOnce({
          Stacks: [
            {
              StackName: 'TestStack',
              StackId: 'test-stack-id',
              StackStatus: StackStatus.ROLLBACK_COMPLETE,
              CreationTime: new Date()
            }
          ]
        })
        .resolvesOnce({
          Stacks: [
            {
              StackName: 'TestStack',
              StackId: 'test-stack-id',
              StackStatus: StackStatus.DELETE_COMPLETE,
              CreationTime: new Date()
            }
          ]
        })
        .resolves({
          Stacks: [
            {
              StackName: 'TestStack',
              StackId: 'new-stack-id',
              StackStatus: StackStatus.CREATE_COMPLETE,
              CreationTime: new Date()
            }
          ]
        })

      mockCfnClient.on(DeleteStackCommand).resolves({})
      mockCfnClient
        .on(CreateChangeSetCommand)
        .resolves({ Id: 'test-cs-id', StackId: 'new-stack-id' })
      mockCfnClient.on(DescribeChangeSetCommand).resolves({
        Status: ChangeSetStatus.CREATE_COMPLETE,
        Changes: [{ Type: 'Resource' }]
      })
      mockCfnClient.on(ExecuteChangeSetCommand).resolves({})

      const result = await deployStack(
        cfn,
        {
          StackName: 'TestStack',
          TemplateBody: '{}',
          Capabilities: []
        },
        'test-cs',
        false,
        false,
        false,
        60
      )

      expect(mockCfnClient.commandCalls(DeleteStackCommand)).toHaveLength(1)
      expect(core.info).toHaveBeenCalledWith(
        expect.stringContaining('ROLLBACK_COMPLETE')
      )
      expect(result.stackId).toBe('new-stack-id')
    })

    it('sends DeploymentConfig on delete and create change set when mode is set', async () => {
      // First call: getStack returns ROLLBACK_COMPLETE
      // Second call: waitUntilStackDeleteComplete sees DELETE_COMPLETE
      // Third call: waitUntilStackOperationComplete after execute
      mockCfnClient
        .on(DescribeStacksCommand)
        .resolvesOnce({
          Stacks: [
            {
              StackName: 'TestStack',
              StackId: 'test-stack-id',
              StackStatus: StackStatus.ROLLBACK_COMPLETE,
              CreationTime: new Date()
            }
          ]
        })
        .resolvesOnce({
          Stacks: [
            {
              StackName: 'TestStack',
              StackId: 'test-stack-id',
              StackStatus: StackStatus.DELETE_COMPLETE,
              CreationTime: new Date()
            }
          ]
        })
        .resolves({
          Stacks: [
            {
              StackName: 'TestStack',
              StackId: 'new-stack-id',
              StackStatus: StackStatus.CREATE_COMPLETE,
              CreationTime: new Date()
            }
          ]
        })

      mockCfnClient.on(DeleteStackCommand).resolves({})
      mockCfnClient
        .on(CreateChangeSetCommand)
        .resolves({ Id: 'test-cs-id', StackId: 'new-stack-id' })
      mockCfnClient.on(DescribeChangeSetCommand).resolves({
        Status: ChangeSetStatus.CREATE_COMPLETE,
        Changes: [{ Type: 'Resource' }]
      })
      mockCfnClient.on(ExecuteChangeSetCommand).resolves({})

      const result = await deployStack(
        cfn,
        {
          StackName: 'TestStack',
          TemplateBody: '{}',
          Capabilities: [],
          DeploymentConfig: { Mode: 'EXPRESS', DisableRollback: false }
        },
        'test-cs',
        false,
        false,
        false,
        60
      )

      expect(
        mockCfnClient.commandCalls(DeleteStackCommand)[0].args[0].input
      ).toMatchObject({
        DeploymentConfig: { Mode: 'EXPRESS', DisableRollback: false }
      })
      expect(
        mockCfnClient.commandCalls(CreateChangeSetCommand)[0].args[0].input
      ).toMatchObject({
        DeploymentConfig: { Mode: 'EXPRESS', DisableRollback: false }
      })
      expect(result.stackId).toBe('new-stack-id')
    })

    it('does not delete stack when not in ROLLBACK_COMPLETE state', async () => {
      mockCfnClient.on(DescribeStacksCommand).resolves({
        Stacks: [
          {
            StackName: 'TestStack',
            StackId: 'test-stack-id',
            StackStatus: StackStatus.CREATE_COMPLETE,
            CreationTime: new Date()
          }
        ]
      })

      mockCfnClient
        .on(CreateChangeSetCommand)
        .resolves({ Id: 'test-cs-id', StackId: 'test-stack-id' })
      mockCfnClient.on(DescribeChangeSetCommand).resolves({
        Status: ChangeSetStatus.CREATE_COMPLETE,
        Changes: [{ Type: 'Resource' }]
      })
      mockCfnClient.on(ExecuteChangeSetCommand).resolves({})

      await deployStack(
        cfn,
        {
          StackName: 'TestStack',
          TemplateBody: '{}',
          Capabilities: []
        },
        'test-cs',
        false,
        false,
        false,
        60
      )

      expect(mockCfnClient.commandCalls(DeleteStackCommand)).toHaveLength(0)
    })

    it('handles delete completing when stack disappears', async () => {
      mockCfnClient
        .on(DescribeStacksCommand)
        .resolvesOnce({
          Stacks: [
            {
              StackName: 'TestStack',
              StackId: 'test-stack-id',
              StackStatus: StackStatus.ROLLBACK_COMPLETE,
              CreationTime: new Date()
            }
          ]
        })
        .resolvesOnce({ Stacks: [] })
        .resolves({
          Stacks: [
            {
              StackName: 'TestStack',
              StackId: 'new-stack-id',
              StackStatus: StackStatus.CREATE_COMPLETE,
              CreationTime: new Date()
            }
          ]
        })

      mockCfnClient.on(DeleteStackCommand).resolves({})
      mockCfnClient
        .on(CreateChangeSetCommand)
        .resolves({ Id: 'test-cs-id', StackId: 'new-stack-id' })
      mockCfnClient.on(DescribeChangeSetCommand).resolves({
        Status: ChangeSetStatus.CREATE_COMPLETE,
        Changes: [{ Type: 'Resource' }]
      })
      mockCfnClient.on(ExecuteChangeSetCommand).resolves({})

      const result = await deployStack(
        cfn,
        { StackName: 'TestStack', TemplateBody: '{}', Capabilities: [] },
        'test-cs',
        false,
        false,
        false,
        60
      )

      expect(mockCfnClient.commandCalls(DeleteStackCommand)).toHaveLength(1)
      expect(result.stackId).toBe('new-stack-id')
    })

    it('sends UsePreviousTemplate when updating an existing stack', async () => {
      mockCfnClient.on(DescribeStacksCommand).resolves({
        Stacks: [
          {
            StackName: 'TestStack',
            StackId: 'test-stack-id',
            StackStatus: StackStatus.UPDATE_COMPLETE,
            CreationTime: new Date()
          }
        ]
      })
      mockCfnClient.on(CreateChangeSetCommand).resolves({ Id: 'test-cs-id' })
      mockCfnClient.on(DescribeChangeSetCommand).resolves({
        Status: ChangeSetStatus.CREATE_COMPLETE,
        Changes: [{ Type: 'Resource' }]
      })
      mockCfnClient.on(ExecuteChangeSetCommand).resolves({})

      await deployStack(
        cfn,
        { StackName: 'TestStack', UsePreviousTemplate: true },
        'test-cs',
        false,
        false,
        false,
        60
      )

      const input = mockCfnClient.commandCalls(CreateChangeSetCommand)[0]
        .args[0].input
      expect(input.ChangeSetType).toBe('UPDATE')
      expect(input.UsePreviousTemplate).toBe(true)
      expect(input.TemplateBody).toBeUndefined()
    })

    describe('UsePreviousParameterValues', () => {
      const existing = {
        StackName: 'TestStack',
        StackId: 'test-stack-id',
        StackStatus: StackStatus.UPDATE_COMPLETE,
        CreationTime: new Date(),
        Parameters: [
          { ParameterKey: 'Env', ParameterValue: 'prod' },
          { ParameterKey: 'Size', ParameterValue: 'large' },
          { ParameterKey: 'Removed', ParameterValue: 'x' }
        ]
      }

      const mockChangeSet = () => {
        mockCfnClient.on(CreateChangeSetCommand).resolves({ Id: 'test-cs-id' })
        mockCfnClient.on(DescribeChangeSetCommand).resolves({
          Status: ChangeSetStatus.CREATE_COMPLETE,
          Changes: [{ Type: 'Resource' }]
        })
        mockCfnClient.on(ExecuteChangeSetCommand).resolves({})
      }

      const createInput = () =>
        mockCfnClient.commandCalls(CreateChangeSetCommand)[0].args[0].input

      it('keeps parameters that are in the template and the stack but not overridden', async () => {
        mockCfnClient.on(DescribeStacksCommand).resolves({ Stacks: [existing] })
        mockCfnClient.on(GetTemplateSummaryCommand).resolves({
          Parameters: [
            { ParameterKey: 'Env' },
            { ParameterKey: 'Size' },
            { ParameterKey: 'New' }
          ]
        })
        mockChangeSet()

        await deployStack(
          cfn,
          {
            StackName: 'TestStack',
            TemplateBody: 'body',
            Parameters: [{ ParameterKey: 'Env', ParameterValue: 'dev' }],
            UsePreviousParameterValues: true
          },
          'test-cs',
          false,
          false,
          false,
          60
        )

        expect(
          mockCfnClient.commandCalls(GetTemplateSummaryCommand)[0].args[0].input
        ).toEqual({ TemplateBody: 'body', TemplateURL: undefined })
        expect(createInput().Parameters).toEqual([
          { ParameterKey: 'Env', ParameterValue: 'dev' },
          { ParameterKey: 'Size', UsePreviousValue: true }
        ])
        expect(core.info).toHaveBeenCalledWith(
          'Keeping previous values for parameters: Size'
        )
      })

      it('keeps all stack parameters when there are no overrides', async () => {
        mockCfnClient.on(DescribeStacksCommand).resolves({ Stacks: [existing] })
        mockCfnClient.on(GetTemplateSummaryCommand).resolves({
          Parameters: [{ ParameterKey: 'Env' }, { ParameterKey: 'Size' }]
        })
        mockChangeSet()

        await deployStack(
          cfn,
          {
            StackName: 'TestStack',
            TemplateURL: 'https://bucket.s3.amazonaws.com/t.yaml',
            UsePreviousParameterValues: true
          },
          'test-cs',
          false,
          false,
          false,
          60
        )

        expect(createInput().Parameters).toEqual([
          { ParameterKey: 'Env', UsePreviousValue: true },
          { ParameterKey: 'Size', UsePreviousValue: true }
        ])
      })

      it('uses the stack parameters with use-previous-template and skips GetTemplateSummary', async () => {
        mockCfnClient.on(DescribeStacksCommand).resolves({ Stacks: [existing] })
        mockChangeSet()

        await deployStack(
          cfn,
          {
            StackName: 'TestStack',
            UsePreviousTemplate: true,
            Parameters: [{ ParameterKey: 'Size', ParameterValue: 'small' }],
            UsePreviousParameterValues: true
          },
          'test-cs',
          false,
          false,
          false,
          60
        )

        expect(
          mockCfnClient.commandCalls(GetTemplateSummaryCommand)
        ).toHaveLength(0)
        expect(createInput().Parameters).toEqual([
          { ParameterKey: 'Size', ParameterValue: 'small' },
          { ParameterKey: 'Env', UsePreviousValue: true },
          { ParameterKey: 'Removed', UsePreviousValue: true }
        ])
      })

      it('sends no parameters when the template has none', async () => {
        mockCfnClient
          .on(DescribeStacksCommand)
          .resolves({ Stacks: [{ ...existing, Parameters: undefined }] })
        mockCfnClient.on(GetTemplateSummaryCommand).resolves({})
        mockChangeSet()

        await deployStack(
          cfn,
          {
            StackName: 'TestStack',
            TemplateBody: 'body',
            UsePreviousParameterValues: true
          },
          'test-cs',
          false,
          false,
          false,
          60
        )

        expect(createInput().Parameters).toBeUndefined()
      })

      it('is ignored when the stack is created', async () => {
        const notFound = new CloudFormationServiceException({
          name: 'ValidationError',
          $fault: 'client',
          $metadata: { httpStatusCode: 400 },
          message: 'Stack with id TestStack does not exist'
        })
        mockCfnClient
          .on(DescribeStacksCommand)
          .rejectsOnce(notFound)
          .resolves({ Stacks: [existing] })
        mockChangeSet()

        await deployStack(
          cfn,
          {
            StackName: 'TestStack',
            TemplateBody: 'body',
            Parameters: [{ ParameterKey: 'Env', ParameterValue: 'dev' }],
            UsePreviousParameterValues: true
          },
          'test-cs',
          false,
          false,
          false,
          60
        )

        expect(
          mockCfnClient.commandCalls(GetTemplateSummaryCommand)
        ).toHaveLength(0)
        expect(createInput().ChangeSetType).toBe('CREATE')
        expect(createInput().Parameters).toEqual([
          { ParameterKey: 'Env', ParameterValue: 'dev' }
        ])
        expect(core.info).toHaveBeenCalledWith(
          expect.stringContaining('no previous parameter values to keep')
        )
      })
    })

    it('fails when UsePreviousTemplate is set and the stack does not exist', async () => {
      const notFound = new CloudFormationServiceException({
        name: 'ValidationError',
        $fault: 'client',
        $metadata: { httpStatusCode: 400 },
        message: 'Stack with id TestStack does not exist'
      })
      notFound.name = 'ValidationError'
      mockCfnClient.on(DescribeStacksCommand).rejects(notFound)

      await expect(
        deployStack(
          cfn,
          { StackName: 'TestStack', UsePreviousTemplate: true },
          'test-cs',
          false,
          false,
          false,
          60
        )
      ).rejects.toThrow("Cannot use 'use-previous-template'")
      expect(mockCfnClient.commandCalls(CreateChangeSetCommand)).toHaveLength(0)
    })

    it('handles delete completing via ValidationError', async () => {
      const validationError = new CloudFormationServiceException({
        name: 'ValidationError',
        $fault: 'client',
        $metadata: { httpStatusCode: 400 },
        message: 'Stack does not exist'
      })
      validationError.name = 'ValidationError'

      mockCfnClient
        .on(DescribeStacksCommand)
        .resolvesOnce({
          Stacks: [
            {
              StackName: 'TestStack',
              StackId: 'test-stack-id',
              StackStatus: StackStatus.ROLLBACK_COMPLETE,
              CreationTime: new Date()
            }
          ]
        })
        .rejectsOnce(validationError)
        .resolves({
          Stacks: [
            {
              StackName: 'TestStack',
              StackId: 'new-stack-id',
              StackStatus: StackStatus.CREATE_COMPLETE,
              CreationTime: new Date()
            }
          ]
        })

      mockCfnClient.on(DeleteStackCommand).resolves({})
      mockCfnClient
        .on(CreateChangeSetCommand)
        .resolves({ Id: 'test-cs-id', StackId: 'new-stack-id' })
      mockCfnClient.on(DescribeChangeSetCommand).resolves({
        Status: ChangeSetStatus.CREATE_COMPLETE,
        Changes: [{ Type: 'Resource' }]
      })
      mockCfnClient.on(ExecuteChangeSetCommand).resolves({})

      const result = await deployStack(
        cfn,
        { StackName: 'TestStack', TemplateBody: '{}', Capabilities: [] },
        'test-cs',
        false,
        false,
        false,
        60
      )

      expect(result.stackId).toBe('new-stack-id')
    })

    it('creates the stack when DescribeStacks reports it does not exist without a service exception', async () => {
      mockCfnClient
        .on(DescribeStacksCommand)
        .rejectsOnce(new Error('Stack with id TestStack does not exist'))
        .resolves({
          Stacks: [
            {
              StackName: 'TestStack',
              StackId: 'new-stack-id',
              StackStatus: StackStatus.CREATE_COMPLETE,
              CreationTime: new Date()
            }
          ]
        })
      mockCfnClient
        .on(CreateChangeSetCommand)
        .resolves({ Id: 'test-cs-id', StackId: 'new-stack-id' })
      mockCfnClient.on(DescribeChangeSetCommand).resolves({
        Status: ChangeSetStatus.CREATE_COMPLETE,
        Changes: [{ Type: 'Resource' }]
      })
      mockCfnClient.on(ExecuteChangeSetCommand).resolves({})

      const result = await deployStack(
        cfn,
        { StackName: 'TestStack', TemplateBody: '{}', Capabilities: [] },
        'test-cs',
        false,
        false,
        false,
        60
      )

      expect(
        mockCfnClient.commandCalls(CreateChangeSetCommand)[0].args[0].input
          .ChangeSetType
      ).toBe('CREATE')
      expect(result.stackId).toBe('new-stack-id')
    })

    it('handles delete completing via ValidationError', async () => {
      const validationError = new CloudFormationServiceException({
        name: 'ValidationError',
        $fault: 'client',
        $metadata: { httpStatusCode: 400 },
        message: 'Stack does not exist'
      })
      validationError.name = 'ValidationError'

      mockCfnClient
        .on(DescribeStacksCommand)
        .resolvesOnce({
          Stacks: [
            {
              StackName: 'TestStack',
              StackId: 'test-stack-id',
              StackStatus: StackStatus.ROLLBACK_COMPLETE,
              CreationTime: new Date()
            }
          ]
        })
        .rejectsOnce(validationError)
        .resolves({
          Stacks: [
            {
              StackName: 'TestStack',
              StackId: 'new-stack-id',
              StackStatus: StackStatus.CREATE_COMPLETE,
              CreationTime: new Date()
            }
          ]
        })

      mockCfnClient.on(DeleteStackCommand).resolves({})
      mockCfnClient
        .on(CreateChangeSetCommand)
        .resolves({ Id: 'test-cs-id', StackId: 'new-stack-id' })
      mockCfnClient.on(DescribeChangeSetCommand).resolves({
        Status: ChangeSetStatus.CREATE_COMPLETE,
        Changes: [{ Type: 'Resource' }]
      })
      mockCfnClient.on(ExecuteChangeSetCommand).resolves({})

      const result = await deployStack(
        cfn,
        { StackName: 'TestStack', TemplateBody: '{}', Capabilities: [] },
        'test-cs',
        false,
        false,
        false,
        60
      )

      expect(result.stackId).toBe('new-stack-id')
    })

    it('throws error when stack deletion fails', async () => {
      mockCfnClient
        .on(DescribeStacksCommand)
        .resolvesOnce({
          Stacks: [
            {
              StackName: 'TestStack',
              StackId: 'test-stack-id',
              StackStatus: StackStatus.ROLLBACK_COMPLETE,
              CreationTime: new Date()
            }
          ]
        })
        .resolves({
          Stacks: [
            {
              StackName: 'TestStack',
              StackId: 'test-stack-id',
              StackStatus: StackStatus.DELETE_FAILED,
              CreationTime: new Date()
            }
          ]
        })

      mockCfnClient.on(DeleteStackCommand).resolves({})

      await expect(
        deployStack(
          cfn,
          { StackName: 'TestStack', TemplateBody: '{}', Capabilities: [] },
          'test-cs',
          false,
          false,
          false,
          60
        )
      ).rejects.toThrow('Stack deletion failed for TestStack')
    })

    it('times out waiting for stack deletion', async () => {
      mockCfnClient
        .on(DescribeStacksCommand)
        .resolvesOnce({
          Stacks: [
            {
              StackName: 'TestStack',
              StackId: 'test-stack-id',
              StackStatus: StackStatus.ROLLBACK_COMPLETE,
              CreationTime: new Date()
            }
          ]
        })
        .resolves({
          Stacks: [
            {
              StackName: 'TestStack',
              StackId: 'test-stack-id',
              StackStatus: StackStatus.DELETE_IN_PROGRESS,
              CreationTime: new Date()
            }
          ]
        })

      mockCfnClient.on(DeleteStackCommand).resolves({})

      const realDateNow = Date.now
      let callCount = 0
      Date.now = jest.fn(() => {
        callCount++
        // First call is the startTime capture, subsequent calls exceed maxWaitTime
        return callCount <= 1 ? 0 : 2 * 1000 + 1
      })

      const realSetTimeout = global.setTimeout
      global.setTimeout = ((fn: () => void) =>
        realSetTimeout(fn, 0)) as unknown as typeof setTimeout

      await expect(
        deployStack(
          cfn,
          { StackName: 'TestStack', TemplateBody: '{}', Capabilities: [] },
          'test-cs',
          false,
          false,
          false,
          2
        )
      ).rejects.toThrow('Timeout waiting for stack deletion after 2 seconds')

      Date.now = realDateNow
      global.setTimeout = realSetTimeout
    })
  })
})

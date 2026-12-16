import { z } from 'zod'
import * as yaml from 'js-yaml'
import {
  DeploymentConfig,
  DeploymentConfigMode
} from '@aws-sdk/client-cloudformation'
import {
  parseARNs,
  parseNumber,
  parseTags,
  parseParameters,
  parseBoolean
} from './utils'

// Helper transformers
const emptyToUndefined = (val?: string) =>
  val && val.trim().length > 0 ? val : undefined

// One line per supported DeploymentConfig key. `satisfies` makes the compiler
// reject keys that are not on the SDK's DeploymentConfig type.
const deploymentConfigSchema = z.strictObject({
  Mode: z.enum(Object.values(DeploymentConfigMode)).optional(),
  DisableRollback: z.boolean().optional()
}) satisfies z.ZodType<DeploymentConfig>

// Accepts YAML or JSON (JSON is valid YAML). Empty input means not set.
function parseDeploymentConfig(val?: string): DeploymentConfig | undefined {
  if (!val || val.trim().length === 0) return undefined

  let parsed: unknown
  try {
    parsed = yaml.load(val)
  } catch (err) {
    throw new Error(
      `Invalid deployment-config: not valid YAML or JSON (${(err as Error).message})`
    )
  }
  if (parsed === undefined || parsed === null) return undefined

  const result = deploymentConfigSchema.safeParse(parsed)
  if (!result.success) {
    const details = result.error.issues
      .map(issue => {
        if (issue.code === 'unrecognized_keys') {
          return `unknown key(s) ${issue.keys.map(k => `'${k}'`).join(', ')}`
        }
        return `${issue.path.join('.') || 'value'}: ${issue.message}`
      })
      .join('; ')
    throw new Error(`Invalid deployment-config: ${details}`)
  }
  const config = result.data
  if (config.Mode === 'EXPRESS' && config.DisableRollback === undefined) {
    throw new Error(
      'Invalid deployment-config: Mode EXPRESS disables rollback by default; set DisableRollback to true or false explicitly'
    )
  }
  return Object.keys(config).length > 0 ? config : undefined
}

const baseSchema = z.object({
  mode: z
    .enum(['create-and-execute', 'create-only', 'execute-only'])
    .default('create-and-execute'),
  name: z.string().min(1, 'Stack name is required'),
  'http-proxy': z.string().optional().transform(emptyToUndefined),
  'no-wait': z
    .union([z.string(), z.boolean()])
    .optional()
    .transform(parseBoolean)
})

const createSchema = baseSchema
  .extend({
    mode: z.enum(['create-and-execute', 'create-only']),
    template: z.string().optional().transform(emptyToUndefined),
    'use-previous-template': z
      .union([z.string(), z.boolean()])
      .optional()
      .transform(parseBoolean),
    'use-previous-parameter-values': z
      .union([z.string(), z.boolean()])
      .optional()
      .transform(parseBoolean),
    capabilities: z
      .string()
      .optional()
      .transform(val => {
        if (!val) return ['CAPABILITY_IAM']
        // 'none' acknowledges no capabilities. Undefined omits the parameter,
        // because CloudFormation rejects an empty Capabilities list.
        if (val.trim().toLowerCase() === 'none') return undefined
        return val.split(',').map(cap => cap.trim())
      }),
    'parameter-overrides': z.string().optional().transform(parseParameters),
    'fail-on-empty-changeset': z
      .union([z.string(), z.boolean()])
      .optional()
      .transform(parseBoolean),
    'no-execute-changeset': z
      .union([z.string(), z.boolean()])
      .optional()
      .transform(parseBoolean),
    'no-delete-failed-changeset': z
      .union([z.string(), z.boolean()])
      .optional()
      .transform(parseBoolean),
    'disable-rollback': z
      .union([z.string(), z.boolean()])
      .optional()
      .transform(parseBoolean),
    'timeout-in-minutes': z.string().optional().transform(parseNumber),
    'notification-arns': z.string().optional().transform(parseARNs),
    'role-arn': z.string().optional().transform(emptyToUndefined),
    tags: z.string().optional().transform(parseTags),
    'termination-protection': z
      .union([z.string(), z.boolean()])
      .optional()
      .transform(parseBoolean),
    'change-set-name': z.string().optional().transform(emptyToUndefined),
    'include-nested-stacks-change-set': z
      .string()
      .optional()
      .transform(parseBoolean),
    'deployment-mode': z
      .string()
      .optional()
      .transform(val => {
        if (!val) return undefined
        if (val === 'REVERT_DRIFT') return val
        throw new Error(
          `Invalid deployment-mode: ${val}. Only 'REVERT_DRIFT' is supported.`
        )
      }),
    'deployment-config': z.string().optional().transform(parseDeploymentConfig),
    'stack-policy': z.string().optional().transform(emptyToUndefined),
    's3-bucket': z.string().optional().transform(emptyToUndefined),
    's3-prefix': z.string().optional().transform(emptyToUndefined),
    'execute-change-set-id': z
      .string()
      .optional()
      .transform(val => val || undefined)
  })
  .superRefine((val, ctx) => {
    if (val['use-previous-template'] && val.template) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['use-previous-template'],
        message:
          "'use-previous-template' cannot be used together with 'template'"
      })
    } else if (!val['use-previous-template'] && !val.template) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['template'],
        message: 'Template is required for create modes'
      })
    }
    if (val['no-wait']) {
      if (val['no-execute-changeset'] || val.mode === 'create-only') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['no-wait'],
          message:
            "'no-wait' only applies when the change set is executed; remove it, or 'no-execute-changeset' / mode 'create-only'"
        })
      }
      if (val['stack-policy']) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['no-wait'],
          message:
            "'no-wait' cannot be used with 'stack-policy', which is applied after the stack operation finishes"
        })
      }
    }
  })

const executeSchema = baseSchema.extend({
  mode: z.literal('execute-only'),
  'execute-change-set-id': z
    .string()
    .min(1, 'Change set ID is required for execute-only mode'),
  template: z.string().optional().transform(emptyToUndefined),
  'parameter-overrides': z.string().optional().transform(emptyToUndefined),
  'deployment-mode': z.string().optional().transform(emptyToUndefined),
  'deployment-config': z.string().optional().transform(emptyToUndefined),
  capabilities: z.string().optional().transform(emptyToUndefined),
  'fail-on-empty-changeset': z.string().optional().transform(emptyToUndefined),
  'no-execute-changeset': z.string().optional().transform(emptyToUndefined),
  'no-delete-failed-changeset': z
    .string()
    .optional()
    .transform(emptyToUndefined),
  'disable-rollback': z.string().optional().transform(emptyToUndefined),
  'timeout-in-minutes': z.string().optional().transform(emptyToUndefined),
  'notification-arns': z.string().optional().transform(emptyToUndefined),
  'role-arn': z.string().optional().transform(emptyToUndefined),
  tags: z.string().optional().transform(emptyToUndefined),
  'termination-protection': z.string().optional().transform(emptyToUndefined),
  'change-set-name': z.string().optional().transform(emptyToUndefined),
  'include-nested-stacks-change-set': z
    .string()
    .optional()
    .transform(emptyToUndefined),
  's3-bucket': z.string().optional().transform(emptyToUndefined),
  's3-prefix': z.string().optional().transform(emptyToUndefined)
})

const deleteSchema = baseSchema.extend({
  mode: z.literal('delete'),
  'timeout-in-minutes': z.string().optional().transform(parseNumber)
})

export function validateAndParseInputs(
  inputs: Record<string, string | undefined>
) {
  const mode = inputs.mode || 'create-and-execute'

  if (mode === 'delete') {
    return deleteSchema.parse(inputs)
  } else if (mode === 'execute-only') {
    return executeSchema.parse(inputs)
  }

  const parsed = createSchema.parse(inputs)
  // disable-rollback defaults to false in action.yml, so 'unset' and 'false'
  // look the same. It counts as set only when true.
  if (
    parsed['deployment-config']?.DisableRollback === false &&
    parsed['disable-rollback'] === true
  ) {
    throw new Error(
      'Conflicting rollback settings: disable-rollback is true but deployment-config DisableRollback is false; remove one or make them match'
    )
  }
  return parsed
}

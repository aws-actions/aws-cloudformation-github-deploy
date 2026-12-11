import { z } from 'zod'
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

const baseSchema = z.object({
  mode: z
    .enum(['create-and-execute', 'create-only', 'execute-only'])
    .default('create-and-execute'),
  name: z.string().min(1, 'Stack name is required'),
  'http-proxy': z.string().optional().transform(emptyToUndefined)
})

const createSchema = baseSchema
  .extend({
    mode: z.enum(['create-and-execute', 'create-only']),
    template: z.string().optional().transform(emptyToUndefined),
    'use-previous-template': z
      .union([z.string(), z.boolean()])
      .optional()
      .transform(parseBoolean),
    capabilities: z
      .string()
      .optional()
      .transform(val =>
        val ? val.split(',').map(cap => cap.trim()) : ['CAPABILITY_IAM']
      ),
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
  })

const executeSchema = baseSchema.extend({
  mode: z.literal('execute-only'),
  'execute-change-set-id': z
    .string()
    .min(1, 'Change set ID is required for execute-only mode'),
  template: z.string().optional().transform(emptyToUndefined),
  'parameter-overrides': z.string().optional().transform(emptyToUndefined),
  'deployment-mode': z.string().optional().transform(emptyToUndefined),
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

export function validateAndParseInputs(
  inputs: Record<string, string | undefined>
) {
  const mode = inputs.mode || 'create-and-execute'

  if (mode === 'execute-only') {
    return executeSchema.parse(inputs)
  } else {
    return createSchema.parse(inputs)
  }
}

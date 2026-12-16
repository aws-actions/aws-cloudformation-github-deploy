import { validateAndParseInputs } from '../src/validation'

describe('use-previous-template validation', () => {
  it('requires a template by default', () => {
    expect(() =>
      validateAndParseInputs({ mode: 'create-and-execute', name: 'S' })
    ).toThrow('Template is required for create modes')
  })

  it('allows omitting template when use-previous-template is true', () => {
    const inputs = validateAndParseInputs({
      mode: 'create-and-execute',
      name: 'S',
      'use-previous-template': 'true'
    }) as Record<string, unknown>
    expect(inputs['use-previous-template']).toBe(true)
    expect(inputs.template).toBeUndefined()
  })

  it('rejects use-previous-template together with template', () => {
    expect(() =>
      validateAndParseInputs({
        mode: 'create-and-execute',
        name: 'S',
        template: 't.yaml',
        'use-previous-template': 'true'
      })
    ).toThrow("'use-previous-template' cannot be used together with 'template'")
  })

  it('treats use-previous-template false as unset', () => {
    const inputs = validateAndParseInputs({
      mode: 'create-and-execute',
      name: 'S',
      template: 't.yaml',
      'use-previous-template': 'false'
    }) as Record<string, unknown>
    expect(inputs['use-previous-template']).toBe(false)
  })
})

describe('use-previous-parameter-values validation', () => {
  const base = { mode: 'create-and-execute', name: 'S', template: 't.yaml' }

  it('defaults to false', () => {
    const inputs = validateAndParseInputs(base) as Record<string, unknown>
    expect(inputs['use-previous-parameter-values']).toBe(false)
  })

  it('parses true', () => {
    const inputs = validateAndParseInputs({
      ...base,
      'use-previous-parameter-values': 'true'
    }) as Record<string, unknown>
    expect(inputs['use-previous-parameter-values']).toBe(true)
  })
})

describe('no-wait validation', () => {
  const base = { mode: 'create-and-execute', name: 'S', template: 't.yaml' }

  it('defaults to false in every mode', () => {
    for (const mode of ['create-and-execute', 'execute-only', 'delete']) {
      const inputs = validateAndParseInputs({
        ...base,
        mode,
        'execute-change-set-id': 'cs'
      }) as Record<string, unknown>
      expect(inputs['no-wait']).toBe(false)
    }
  })

  it('parses true', () => {
    const inputs = validateAndParseInputs({
      ...base,
      'no-wait': 'true'
    }) as Record<string, unknown>
    expect(inputs['no-wait']).toBe(true)
  })

  it('rejects no-wait when the change set is not executed', () => {
    expect(() =>
      validateAndParseInputs({
        ...base,
        'no-wait': 'true',
        'no-execute-changeset': 'true'
      })
    ).toThrow("'no-wait' only applies when the change set is executed")
  })

  it('rejects no-wait with stack-policy', () => {
    expect(() =>
      validateAndParseInputs({
        ...base,
        'no-wait': 'true',
        'stack-policy': 'p.json'
      })
    ).toThrow("'no-wait' cannot be used with 'stack-policy'")
  })
})

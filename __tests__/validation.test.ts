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

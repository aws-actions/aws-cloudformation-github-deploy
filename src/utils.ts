import * as fs from 'fs'
import { Parameter } from '@aws-sdk/client-cloudformation'
import { HttpsProxyAgent } from 'https-proxy-agent'
import { Tag } from '@aws-sdk/client-cloudformation'
import * as yaml from 'js-yaml'
import * as core from '@actions/core'

export function isUrl(s: string): boolean {
  let url

  try {
    url = new URL(s)
  } catch {
    return false
  }

  return url.protocol === 'https:'
}

export function parseTags(s?: string): Tag[] | undefined {
  if (!s || s.trim().length === 0) return undefined

  try {
    const parsed = yaml.load(s)

    if (!parsed) {
      return undefined
    }

    if (Array.isArray(parsed)) {
      // Handle array format [{Key: 'key', Value: 'value'}, ...]
      return parsed
        .filter(item => item.Key && item.Value !== undefined)
        .map(item => ({
          Key: String(item.Key),
          Value: String(item.Value)
        }))
    } else if (typeof parsed === 'object') {
      // Handle object format {key1: 'value1', key2: 'value2'}
      return Object.entries(parsed).map(([Key, Value]) => ({
        Key,
        Value: String(Value ?? '')
      }))
    }
  } catch (err) {
    core.warning(
      `Ignoring tags: not valid YAML or JSON (${(err as Error).message})`
    )
    return undefined
  }
}

// A CloudFormation parameter name is alphanumeric. A line that starts with
// "Name:" is a YAML map entry; the Key=Value format never has a colon there.
const YAML_MAP_LINE = /^\s*['"]?[A-Za-z0-9]+['"]?\s*:(\s|$)/

// Parses parameter-overrides written as a YAML (or JSON) map of
// name: value. Returns undefined when the input is not such a map, so the
// caller falls back to the Key=Value format.
function parseYamlParameters(s: string): Parameter[] | undefined {
  let parsed: unknown
  try {
    // FAILSAFE keeps every scalar as the exact text written (1.10 stays
    // "1.10", true stays "true"), which is what CloudFormation expects.
    parsed = yaml.load(s, { schema: yaml.FAILSAFE_SCHEMA })
  } catch (err) {
    const firstLine = s.split('\n').find(line => line.trim().length > 0)
    if (firstLine && YAML_MAP_LINE.test(firstLine)) {
      throw new Error(
        `Invalid parameter-overrides: not valid YAML (${(err as Error).message})`
      )
    }
    return undefined
  }

  if (parsed === null || typeof parsed !== 'object') return undefined

  if (Array.isArray(parsed)) {
    // A YAML list such as "- Name: value" is not one of the Key=Value forms
    if (parsed.every(item => item !== null && typeof item === 'object')) {
      throw new Error(
        'Invalid parameter-overrides: a YAML value must be a map of name: value, not a list'
      )
    }
    return undefined
  }

  const entries = Object.entries(parsed)
  // "Name=a: b" parses as a map with key "Name=a"; that is the Key=Value format
  if (entries.some(([key]) => key.includes('='))) return undefined

  return entries.map(([key, value]) => {
    if (value === null || value === undefined) {
      return { ParameterKey: key, ParameterValue: '' }
    }
    if (typeof value === 'string') {
      return { ParameterKey: key, ParameterValue: value }
    }
    if (Array.isArray(value) && value.every(item => typeof item === 'string')) {
      // A list is sent as a comma-delimited string (CommaDelimitedList)
      return { ParameterKey: key, ParameterValue: value.join(',') }
    }
    throw new Error(
      `Invalid parameter-overrides: the value of ${key} must be a string, number, boolean or a list of them`
    )
  })
}

export function parseARNs(s?: string): string[] | undefined {
  return s?.length ? s.split(',') : undefined
}

export function parseString(s?: string): string | undefined {
  return s?.length ? s : undefined
}

export function parseNumber(s?: string): number | undefined {
  if (!s) return undefined
  const num = parseInt(s, 10)
  return isNaN(num) ? undefined : num
}

export function parseBoolean(s?: string | boolean): boolean {
  if (typeof s === 'boolean') return s
  if (!s) return false
  if (s === 'true') return true
  if (s === 'false') return false
  return !!+s // Legacy: "1" -> true, "0" -> false
}

export function parseParameters(
  parameterOverrides?: string
): Parameter[] | undefined {
  if (!parameterOverrides) return undefined

  // Case 1: Empty string
  if (parameterOverrides.trim().length === 0) return undefined

  // Case 2: Try URL to JSON file. Only file and http(s) URLs count: a YAML
  // line such as "Env: prod" also parses as a URL with an "env:" scheme.
  let url: URL | undefined
  try {
    url = new URL(parameterOverrides)
  } catch {
    url = undefined
  }
  if (url && ['file:', 'http:', 'https:'].includes(url.protocol)) {
    const rawParameters = fs.readFileSync(url, 'utf-8')

    return JSON.parse(rawParameters)
  }

  // Case 3: YAML or JSON map "Key: value", one per line
  const yamlParameters = parseYamlParameters(parameterOverrides)
  if (yamlParameters) {
    return yamlParameters.length > 0 ? yamlParameters : undefined
  }

  // Case 4: String format "key=value,key2=value2"
  const parameters = new Map<string, string>()
  parameterOverrides
    .trim()
    .split(/,(?=(?:(?:[^"']*["|']){2})*[^"']*$)/g)
    .forEach(parameter => {
      const values = parameter.trim().split('=')
      const key = values[0]
      const value = values.slice(1).join('=')
      let param = parameters.get(key)
      param = !param ? value : [param, value].join(',')
      if (
        (param.startsWith("'") && param.endsWith("'")) ||
        (param.startsWith('"') && param.endsWith('"'))
      ) {
        param = param.substring(1, param.length - 1)
      }
      parameters.set(key, param)
    })

  return [...parameters.keys()].map(key => {
    return {
      ParameterKey: key,
      ParameterValue: parameters.get(key)
    }
  })
}

export function parseDeploymentMode(s: string): 'REVERT_DRIFT' | undefined {
  const parsed = parseString(s)

  if (!parsed) {
    return undefined
  }

  if (parsed === 'REVERT_DRIFT') {
    return parsed
  }

  throw new Error(
    `Invalid deployment-mode: ${parsed}. Only 'REVERT_DRIFT' is supported.`
  )
}

export async function withRetry<T>(
  operation: () => Promise<T>,
  maxRetries = 5,
  initialDelayMs = 1000
): Promise<T> {
  let retryCount = 0
  let delay = initialDelayMs

  while (true) {
    try {
      return await operation()
    } catch (error: unknown) {
      // Check for CloudFormation throttling errors
      // CloudFormation uses error.name === 'Throttling' with message 'Rate exceeded'
      const isThrottling =
        error instanceof Error &&
        (error.name === 'Throttling' ||
          error.name === 'ThrottlingException' ||
          error.name === 'TooManyRequestsException' ||
          error.message.includes('Rate exceeded'))

      if (isThrottling) {
        if (retryCount >= maxRetries) {
          throw new Error(
            `Maximum retry attempts (${maxRetries}) reached. Last error: ${
              (error as Error).message
            }`
          )
        }

        retryCount++
        core.info(
          `Rate limit exceeded. Attempt ${retryCount}/${maxRetries}. Waiting ${
            delay / 1000
          } seconds before retry...`
        )
        await new Promise(resolve => setTimeout(resolve, delay))
        delay = Math.min(delay * 2, 30000) // Exponential backoff, max 30s
      } else {
        throw error
      }
    }
  }
}

// Treat any non-200 proxy CONNECT reply as a failed connection.
export class StrictHttpsProxyAgent extends HttpsProxyAgent<string> {
  async connect(
    req: Parameters<HttpsProxyAgent<string>['connect']>[0],
    opts: Parameters<HttpsProxyAgent<string>['connect']>[1]
  ): ReturnType<HttpsProxyAgent<string>['connect']> {
    let status: number | undefined
    req.once('proxyConnect', (connect: { statusCode?: number }) => {
      status = connect.statusCode
    })
    const socket = await super.connect(req, opts)
    if (status !== 200) {
      socket.destroy()
      throw new Error(`Proxy CONNECT failed with HTTP ${status}`)
    }
    return socket
  }
}

export function configureProxy(
  proxyServer: string | undefined
): HttpsProxyAgent<string> | undefined {
  const proxyFromEnv = process.env.HTTP_PROXY || process.env.http_proxy

  if (proxyFromEnv || proxyServer) {
    let proxyToSet = null

    if (proxyServer) {
      console.log(`Setting proxy from actions input: ${proxyServer}`)
      proxyToSet = proxyServer
    } else {
      console.log(`Setting proxy from environment: ${proxyFromEnv}`)
      proxyToSet = proxyFromEnv
    }

    if (proxyToSet) {
      return new StrictHttpsProxyAgent(proxyToSet)
    }
  }
}

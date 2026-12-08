import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { ReadonlyUserAgentState } from '~/shared/types'
import { setRequestHeaders } from './http-requests'

const firefoxState: ReadonlyUserAgentState = {
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:159.0) Gecko/20100101 Firefox/159.0',
  browser: 'firefox',
  os: 'windows',
  version: { browser: { major: 159, full: '159.0' } },
}

const chromeState: ReadonlyUserAgentState = {
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0',
  browser: 'chrome',
  os: 'windows',
  version: { browser: { major: 157, full: '157.0.8092.39' } },
}

const safariState: ReadonlyUserAgentState = {
  userAgent:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15',
  browser: 'safari',
  os: 'macOS',
  version: { browser: { major: 26, full: '26.1' } },
}

const headerValues = (
  rules: Array<chrome.declarativeNetRequest.Rule>,
  ruleId: number
): Record<string, { operation: string; value?: string }> => {
  const rule = rules.find((r) => r.id === ruleId)
  expect(rule).toBeDefined()

  const result: Record<string, { operation: string; value?: string }> = {}

  for (const header of rule?.action.requestHeaders || []) {
    result[header.header] = { operation: header.operation, value: header.value }
  }

  return result
}

describe('setRequestHeaders', () => {
  beforeEach(() => {
    vi.stubGlobal('chrome', {
      declarativeNetRequest: {
        ResourceType: { MAIN_FRAME: 'main_frame', SUB_FRAME: 'sub_frame', IMAGE: 'image' },
        updateDynamicRules: vi.fn().mockResolvedValue(undefined),
      },
    })
  })

  test('Firefox spoof sends Firefox Accept/Accept-Language and removes all client hints', async () => {
    const rules = await setRequestHeaders(firefoxState)
    const uaHeaders = headerValues(rules, 1)
    const acceptHeaders = headerValues(rules, 8)
    const clientHints = headerValues(rules, 2)

    expect(uaHeaders['User-Agent'].value).toBe(firefoxState.userAgent)
    expect(uaHeaders['Accept']).toBeUndefined() // only documents get a custom Accept header
    expect(uaHeaders['Accept-Language'].value).toBe('en-US')
    expect(acceptHeaders['Accept'].value).toBe(
      'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8'
    )

    for (const header of ['Sec-CH-UA', 'Sec-CH-UA-Full-Version-List', 'Sec-CH-UA-Platform', 'Sec-CH-UA-Mobile']) {
      expect(clientHints[header].operation).toBe('remove')
    }
  })

  test('Chrome spoof sends Chrome Accept/Accept-Language and sets client hints', async () => {
    const rules = await setRequestHeaders(chromeState)
    const uaHeaders = headerValues(rules, 1)
    const acceptHeaders = headerValues(rules, 8)
    const clientHints = headerValues(rules, 2)

    expect(uaHeaders['Accept-Language'].value).toBe('en-US,en;q=0.9')
    expect(acceptHeaders['Accept'].value).toContain('application/signed-exchange')
    expect(clientHints['Sec-CH-UA'].operation).toBe('set')
    expect(clientHints['Sec-CH-UA'].value).toContain('Google Chrome')
  })

  test('Safari spoof sends Safari Accept/Accept-Language and removes all client hints', async () => {
    const rules = await setRequestHeaders(safariState)
    const uaHeaders = headerValues(rules, 1)
    const acceptHeaders = headerValues(rules, 8)
    const clientHints = headerValues(rules, 2)

    expect(uaHeaders['Accept-Language'].value).toBe('en-US')
    expect(acceptHeaders['Accept'].value).toBe('text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8')
    expect(clientHints['Sec-CH-UA-Platform'].operation).toBe('remove')
  })

  test('excluded sites are left untouched, and the next navigation is still spoofed', async () => {
    const rules = await setRequestHeaders(firefoxState, { exceptDomains: ['github.com'] }, true)

    // the whole frame tree of the excluded site is skipped
    const skip = rules.find((r) => r.id === 4)
    expect(skip?.action.type).toBe('allowAllRequests')
    expect(skip?.priority).toBe(2)
    expect(skip?.condition.requestDomains).toEqual(['github.com'])

    // every spoofing rule has a main frame copy above the "allowAllRequests" one (including the Accept header)
    for (const [original, copy] of [
      [1, 5],
      [2, 6],
      [3, 7],
      [8, 9],
    ]) {
      const source = rules.find((r) => r.id === original)
      const main = rules.find((r) => r.id === copy)

      expect(main?.priority).toBe(3)
      expect(main?.action).toEqual(source?.action)
      expect(main?.condition.resourceTypes).toEqual(['main_frame'])
      expect(main?.condition.excludedRequestDomains).toContain('github.com')
    }
  })
})

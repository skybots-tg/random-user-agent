import { describe, expect, test } from 'vitest'
import { chrome, edge, firefox, opera, safari } from './browser-versions'

describe('version', () => {
  test('randomChromeVersion', async () => {
    for (let i = 0; i < 300; i++) {
      const [major, full] = chrome()

      expect(major).toBeGreaterThanOrEqual(122)
      expect(full).toMatch(/^\d{2,3}\.0\.\d{4}\.\d{2,3}$/)
    }
  })

  test('randomFirefoxVersion', async () => {
    for (let i = 0; i < 300; i++) {
      const [major, full] = firefox()

      expect(major).toBeGreaterThanOrEqual(121)
      expect(full).toMatch(/^\d{2,3}\.0$/) // e.g. "157.0", never "157.0esr"
    }
  })

  test('randomOperaVersion', async () => {
    for (let i = 0; i < 300; i++) {
      const [major, full] = opera()

      expect(major).toBeGreaterThanOrEqual(102)
      expect(full).toMatch(/^\d{2,3}\.0\.\d{4}\.\d{2,3}$/)
    }
  })

  test('randomSafariVersion', async () => {
    for (let i = 0; i < 300; i++) {
      const [major, full] = safari()

      // Safari is versioned by its marketing version (18.x, 26.x), not by the WebKit build (605.x/625.x)
      expect(major).toBeGreaterThanOrEqual(18)
      expect(full).toMatch(/^\d{2}\.\d{1,2}(\.\d{1,2}|)$/)
    }
  })

  test('safariVersionUsesTheExactLatestMajor', () => {
    // Safari has no 24.x/25.x releases; the major must not be decreased by majorDelta
    for (let i = 0; i < 300; i++) {
      expect(safari(26)[0]).toBe(26)
    }
  })

  test('randomEdgeVersion', async () => {
    for (let i = 0; i < 30; i++) {
      const [major, full] = edge()

      expect(major).toBeGreaterThanOrEqual(102)
      expect(full).toMatch(/^\d{3}\.0\.\d{3,4}\.\d{1,3}$/)
    }
  })
})

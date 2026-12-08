import { browserBrands, isMobile, platform } from '~/shared/client-hint'
import { canonizeDomain, validateDomainOrIP } from '~/shared'
import type { ContentScriptPayload, ReadonlyUserAgentState } from '~/shared/types'

// copy-paste of chrome.declarativeNetRequest.RuleActionType type (FireFox v124 does not have it)
// https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest#type-RuleActionType
enum RuleActionType {
  BLOCK = 'block', // Block the network request
  REDIRECT = 'redirect', // Redirect the network request
  ALLOW = 'allow', // Allow the network request. The request won't be intercepted if there is an allow rule which matches it
  UPGRADE_SCHEME = 'upgradeScheme', // Upgrade the network request url's scheme to https if the request is http or ftp
  MODIFY_HEADERS = 'modifyHeaders', // Modify request/response headers from the network request
  ALLOW_ALL_REQUESTS = 'allowAllRequests', // Allow all requests within a frame hierarchy, including the frame request itself
}

// copy-paste of chrome.declarativeNetRequest.HeaderOperation type (FireFox v124 does not have it)
// https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest#type-HeaderOperation
enum HeaderOperation {
  APPEND = 'append', // Adds a new entry for the specified header. This operation is not supported for request headers
  SET = 'set', // Sets a new value for the specified header, removing any existing headers with the same name
  REMOVE = 'remove', // Removes all entries for the specified header
}

// Note: the rule IDs must be unique, and do not change them after the extension is published.
// The rule IDs are used to remove the existing rules before adding new ones.
const RuleIDs: {
  readonly [
    _ in
      | 'ReplaceUserAgent'
      | 'ReplaceClientHints'
      | 'ProvidePayload'
      | 'SkipDisabledPages'
      | 'MainFrameUserAgent'
      | 'MainFrameClientHints'
      | 'MainFramePayload'
      | 'ReplaceAccept'
      | 'MainFrameAccept'
  ]: number
} = {
  ReplaceUserAgent: 1,
  ReplaceClientHints: 2,
  ProvidePayload: 3,
  SkipDisabledPages: 4,
  MainFrameUserAgent: 5,
  MainFrameClientHints: 6,
  MainFramePayload: 7,
  ReplaceAccept: 8,
  MainFrameAccept: 9,
}

// the rule IDs of the main frame copies (see below why they are needed)
const mainFrameCopyIDs: Readonly<Record<number, number>> = {
  [RuleIDs.ReplaceUserAgent]: RuleIDs.MainFrameUserAgent,
  [RuleIDs.ReplaceClientHints]: RuleIDs.MainFrameClientHints,
  [RuleIDs.ProvidePayload]: RuleIDs.MainFramePayload,
  [RuleIDs.ReplaceAccept]: RuleIDs.MainFrameAccept,
}

enum HeaderNames {
  USER_AGENT = 'User-Agent',
  ACCEPT = 'Accept',
  ACCEPT_LANGUAGE = 'Accept-Language',
  CLIENT_HINT_FULL_VERSION = 'Sec-CH-UA-Full-Version', // deprecated, https://mzl.la/3g1NzEI
  CLIENT_HINT_PLATFORM_VERSION = 'Sec-CH-UA-Platform-Version', // https://mzl.la/3yyNXAY
  CLIENT_HINT_BRAND_MAJOR = 'Sec-CH-UA', // https://mzl.la/3EaQyoi
  CLIENT_HINT_BRAND_FULL = 'Sec-CH-UA-Full-Version-List', // https://mzl.la/3C3x5TT
  CLIENT_HINT_PLATFORM = 'Sec-CH-UA-Platform', // https://mzl.la/3EbrbTj
  CLIENT_HINT_MOBILE = 'Sec-CH-UA-Mobile', // https://mzl.la/3SYTA3f
  CLIENT_HINT_ARCH = 'Sec-CH-UA-Arch',
  CLIENT_HINT_BITNESS = 'Sec-CH-UA-Bitness',
  CLIENT_HINT_MODEL = 'Sec-CH-UA-Model',
  CLIENT_HINT_WOW64 = 'Sec-CH-UA-WoW64',
  SERVER_TIMING = 'server-timing', // https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Server-Timing
}

// the following domains are always excluded from the rules
const alwaysExcludedFor: ReadonlyArray<string> = ['challenges.cloudflare.com'].map(canonizeDomain)

/** The spoofed UI language. Firefox for Linux puts the locale into its User-Agent, so keep both in sync. */
const languageFor = (ua: ReadonlyUserAgentState): string => {
  if (ua.browser === 'firefox') {
    const match = ua.userAgent.match(/;\s*([a-z]{2}-[A-Z]{2});\s*rv:/)

    if (match) {
      return match[1]
    }
  }

  return 'en-US'
}

/** Languages advertised through `navigator.languages` and the `Accept-Language` header. */
const languagesFor = (ua: ReadonlyUserAgentState): ReadonlyArray<string> => {
  const language = languageFor(ua)

  // Blink appends the language-only fallback (en-US -> en); Gecko and WebKit send only the preference itself
  if (ua.browser === 'chrome' || ua.browser === 'opera' || ua.browser === 'edge') {
    const base = language.split('-')[0]

    return base !== language ? [language, base] : [language]
  }

  return [language]
}

/** Firefox and Safari send a single preferred language, which also avoids invented q-values. */
const acceptLanguageFor = (ua: ReadonlyUserAgentState): string => {
  const languages = languagesFor(ua)

  return languages.length > 1 ? `${languages[0]},${languages[1]};q=0.9` : languages[0]
}

/** `Accept` must match the spoofed engine, otherwise it gives the real browser away. */
const acceptFor = (ua: ReadonlyUserAgentState): string => {
  switch (ua.browser) {
    case 'firefox':
      return 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8'

    case 'safari':
      return 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'

    default:
      return 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7'
  }
}

/** `Sec-CH-UA-Platform-Version` must not contradict the version in the spoofed User-Agent. */
const platformVersionFor = (ua: ReadonlyUserAgentState): string => {
  const twoOrThree = (value: string): string => {
    const parts = value.split('.')

    while (parts.length < 3) {
      parts.push('0')
    }

    return parts.slice(0, 3).join('.')
  }

  switch (ua.os) {
    case 'windows':
      return '10.0.0'

    case 'macOS': {
      const match = ua.userAgent.match(/Mac OS X (\d+)[._](\d+)/)

      return match ? `${match[1]}.${match[2]}.0` : '14.0.0'
    }

    case 'android': {
      const match = ua.userAgent.match(/Android (\d+(?:\.\d+){0,2})/)

      return match ? twoOrThree(match[1]) : '14.0.0'
    }

    case 'iOS': {
      const match = ua.userAgent.match(/CPU iPhone OS (\d+)(?:_(\d+))?/)

      return match ? `${match[1]}.${match[2] ?? '0'}.0` : '18.0.0'
    }

    case 'linux':
      return '6.5.0'
  }

  return ''
}

/**
 * Enables the request headers modification.
 *
 * The filter parameter is optional and can be used to apply the rules only to specific domains.
 * If filter is not provided, the rules are applied to all domains.
 *
 * Enabling payload sending means that the JS protection is enabled.
 *
 * To debug the rules, you can use the following page:
 * https://www.whatismybrowser.com/detect/what-http-headers-is-my-browser-sending
 *
 * @link https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest
 *
 * @throws {Error} If the rules cannot be set
 */
export async function setRequestHeaders(
  ua: ReadonlyUserAgentState,
  filter?: { applyToDomains?: ReadonlyArray<string>; exceptDomains?: ReadonlyArray<string> },
  sendPayload: boolean = false
): Promise<Array<chrome.declarativeNetRequest.Rule>> {
  const condition: chrome.declarativeNetRequest.RuleCondition = {
    resourceTypes: Object.values(chrome?.declarativeNetRequest?.ResourceType || {}),
  }

  // the condition of the pages (with all their frames and sub-requests) where the extension must do nothing
  let disabledPages: chrome.declarativeNetRequest.RuleCondition | undefined

  if (filter?.applyToDomains && filter.applyToDomains.length > 0) {
    // initiatorDomains: The rule only matches network requests originating from this list of domains. If the list
    //                   is omitted, the rule is applied to requests from all domains. An empty list is not allowed.
    //                   A canonical domain should be used. This matches against the request initiator and not the
    //                   request URL.
    //   requestDomains: The rule only matches network requests when the domain matches one from this list. If the
    //                   list is omitted, the rule is applied to requests from all domains. An empty list is not
    //                   allowed. A canonical domain should be used.
    //
    // https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest#type-MatchedRulesFilter
    // https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/declarativeNetRequest/RuleCondition
    const list = filter.applyToDomains.map(canonizeDomain).filter(validateDomainOrIP)

    if (list.length) {
      condition.initiatorDomains = condition.requestDomains = list

      // the pages of other sites are left untouched entirely, even if they load something from the listed domains
      disabledPages = {
        excludedRequestDomains: list,
        resourceTypes: ['main_frame'] as Array<chrome.declarativeNetRequest.ResourceType>,
      }
    }
  }

  if (filter?.exceptDomains && filter.exceptDomains.length > 0) {
    // excludedInitiatorDomains: The rule does not match network requests originating from this list of domains.
    //                           If the list is empty or omitted, no domains are excluded. This takes precedence
    //                           over initiatorDomains. A canonical domain should be used. This matches against
    //                           the request initiator and not the request URL.
    //   excludedRequestDomains: The rule does not match network requests when the domains matches one from this
    //                           list. If the list is empty or omitted, no domains are excluded. This takes
    //                           precedence over requestDomains. A canonical domain should be used.
    const list = filter.exceptDomains.map(canonizeDomain).filter(validateDomainOrIP)

    if (list.length) {
      condition.excludedInitiatorDomains = condition.excludedRequestDomains = list

      // the domain checks above match the request initiator, which is the frame origin and not the page in the tab.
      // so the third-party frames on the excluded sites (e.g. Google's anti-bot "sodar" frame from the
      // adtrafficquality.google on google.com) were still spoofed, revealing two different user-agents to the same
      // site. this rule disables the extension for the whole frame tree of the excluded pages
      disabledPages = {
        requestDomains: list,
        resourceTypes: ['main_frame', 'sub_frame'] as Array<chrome.declarativeNetRequest.ResourceType>,
      }
    }
  }

  // add the always excluded domains to the condition
  if (condition.excludedInitiatorDomains) {
    condition.excludedInitiatorDomains = [...new Set(condition.excludedInitiatorDomains.concat(alwaysExcludedFor))]
  } else {
    condition.excludedInitiatorDomains = [...alwaysExcludedFor]
  }

  // and do the same for the request domains
  if (condition.excludedRequestDomains) {
    condition.excludedRequestDomains = [...new Set(condition.excludedRequestDomains.concat(alwaysExcludedFor))]
  } else {
    condition.excludedRequestDomains = [...alwaysExcludedFor]
  }

  const brandsWithMajor = (() => {
    switch (ua.browser) {
      case 'chrome':
        return browserBrands('chrome', ua.version.browser.major)
      case 'opera':
        return browserBrands('opera', ua.version.browser.major, ua.version.underHood?.major || 0)
      case 'edge':
        return browserBrands('edge', ua.version.browser.major, ua.version.underHood?.major || 0)
    }

    return []
  })()

  const brandsWithFull = (() => {
    switch (ua.browser) {
      case 'chrome':
        return browserBrands('chrome', ua.version.browser.full)
      case 'opera':
        return browserBrands('opera', ua.version.browser.full, ua.version.underHood?.full || '')
      case 'edge':
        return browserBrands('edge', ua.version.browser.full, ua.version.underHood?.full || '')
    }

    return []
  })()

  const setPlatform = platform(ua.os)
  const setIsMobile = isMobile(ua.os)

  const payload: ContentScriptPayload = {
    current: ua,
    brands: {
      major: brandsWithMajor,
      full: brandsWithFull,
    },
    platform: setPlatform,
    platformVersion: platformVersionFor(ua),
    isMobile: setIsMobile,
    languages: languagesFor(ua),
  }

  /**
   * Firefox and Safari do not support client hints at all, so *every* `Sec-CH-UA-*` header must be
   * removed. Setting only some of them (e.g. `Sec-CH-UA-Platform`) is worse than doing nothing,
   * because it creates a combination no real browser sends.
   */
  const clientHintHeaders: Array<chrome.declarativeNetRequest.ModifyHeaderInfo> =
    brandsWithMajor.length > 0
      ? [
          {
            operation: HeaderOperation.SET,
            header: HeaderNames.CLIENT_HINT_BRAND_MAJOR,
            value: brandsWithMajor.map((b) => `"${b.brand}";v="${b.version}"`).join(', '),
          },
          {
            operation: HeaderOperation.SET,
            header: HeaderNames.CLIENT_HINT_BRAND_FULL,
            value: brandsWithFull.map((b) => `"${b.brand}";v="${b.version}"`).join(', '),
          },
          {
            operation: HeaderOperation.SET,
            header: HeaderNames.CLIENT_HINT_PLATFORM,
            value: `"${setPlatform}"`,
          },
          {
            operation: HeaderOperation.SET,
            header: HeaderNames.CLIENT_HINT_MOBILE,
            value: setIsMobile ? '?1' : '?0',
          },
        ]
      : [
          { operation: HeaderOperation.REMOVE, header: HeaderNames.CLIENT_HINT_BRAND_MAJOR },
          { operation: HeaderOperation.REMOVE, header: HeaderNames.CLIENT_HINT_BRAND_FULL },
          { operation: HeaderOperation.REMOVE, header: HeaderNames.CLIENT_HINT_PLATFORM },
          { operation: HeaderOperation.REMOVE, header: HeaderNames.CLIENT_HINT_MOBILE },
        ]

  clientHintHeaders.push(
    { operation: HeaderOperation.REMOVE, header: HeaderNames.CLIENT_HINT_FULL_VERSION },
    { operation: HeaderOperation.REMOVE, header: HeaderNames.CLIENT_HINT_PLATFORM_VERSION },
    { operation: HeaderOperation.REMOVE, header: HeaderNames.CLIENT_HINT_ARCH },
    { operation: HeaderOperation.REMOVE, header: HeaderNames.CLIENT_HINT_BITNESS },
    { operation: HeaderOperation.REMOVE, header: HeaderNames.CLIENT_HINT_MODEL },
    { operation: HeaderOperation.REMOVE, header: HeaderNames.CLIENT_HINT_WOW64 }
  )

  const rules: Array<chrome.declarativeNetRequest.Rule> = [
    {
      id: RuleIDs.ReplaceUserAgent,
      action: {
        type: RuleActionType.MODIFY_HEADERS,
        requestHeaders: [
          {
            operation: HeaderOperation.SET,
            header: HeaderNames.USER_AGENT,
            value: ua.userAgent,
          },
          {
            operation: HeaderOperation.SET,
            header: HeaderNames.ACCEPT_LANGUAGE,
            value: acceptLanguageFor(ua),
          },
        ],
      },
      condition,
    },
    {
      // `Accept` describes the requested document, so it must not be applied to images, scripts, etc.
      id: RuleIDs.ReplaceAccept,
      action: {
        type: RuleActionType.MODIFY_HEADERS,
        requestHeaders: [
          {
            operation: HeaderOperation.SET,
            header: HeaderNames.ACCEPT,
            value: acceptFor(ua),
          },
        ],
      },
      condition: { ...condition, resourceTypes: ['main_frame', 'sub_frame'] },
    },
    {
      id: RuleIDs.ReplaceClientHints,
      action: {
        type: RuleActionType.MODIFY_HEADERS,
        requestHeaders: clientHintHeaders,
      },
      condition,
    },
  ]

  if (sendPayload) {
    rules.push({
      id: RuleIDs.ProvidePayload,
      action: {
        type: RuleActionType.MODIFY_HEADERS,
        responseHeaders: [
          {
            operation: HeaderOperation.SET,
            header: HeaderNames.SERVER_TIMING,
            value: `${__UNIQUE_HEADER_KEY_NAME__};desc="${btoa(JSON.stringify(payload)).replace(/=/g, '_')}"`,
          },
        ],
      },
      // the payload is read from the navigation timing only, so there is no need to add it to the other responses
      // (and to overwrite the original server-timing header of the API responses, for example)
      condition: {
        ...condition,
        resourceTypes: ['main_frame', 'sub_frame'] as Array<chrome.declarativeNetRequest.ResourceType>,
      },
    })
  }

  if (disabledPages) {
    // the top-level navigations depend on the destination only (the initiator is the previous page, e.g. a search
    // results page for a click on the result)
    const mainFrames: chrome.declarativeNetRequest.RuleCondition = {
      resourceTypes: ['main_frame'] as Array<chrome.declarativeNetRequest.ResourceType>,
      excludedRequestDomains: condition.excludedRequestDomains,
    }

    if (condition.requestDomains) {
      mainFrames.requestDomains = condition.requestDomains
    }

    rules.push(
      {
        id: RuleIDs.SkipDisabledPages,
        // must be higher than the priority of the rules above (1 by default) to take precedence over them
        priority: 2,
        action: { type: RuleActionType.ALLOW_ALL_REQUESTS },
        condition: disabledPages,
      },
      // FireFox applies the "allowAllRequests" rule of the current page to the next navigation in the same tab too,
      // so the main frame requests get their own copies of the rules with the priority above it
      ...rules
        .filter((rule) => rule.id in mainFrameCopyIDs)
        .map((rule) => ({ ...rule, id: mainFrameCopyIDs[rule.id], priority: 3, condition: mainFrames }))
    )
  }

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: Object.values(RuleIDs), // remove existing rules
    addRules: rules,
  })

  return rules
}

/** Unsets the request headers. */
export async function unsetRequestHeaders(): Promise<void> {
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: Object.values(RuleIDs), // remove existing rules
  })
}

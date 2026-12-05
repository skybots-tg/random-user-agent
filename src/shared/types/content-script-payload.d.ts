import type { DeepReadonly } from '~/types'
import type { ReadonlyUserAgentState } from './user-agent-state'

/** The payload sent by the background script to the content script. */
export type ContentScriptPayload<TBrand = { readonly brand: string; readonly version: string }> = DeepReadonly<{
  current: ReadonlyUserAgentState
  brands: {
    major: Array<TBrand>
    full: Array<TBrand>
  }
  platform: 'Windows' | 'Linux' | 'macOS' | 'iOS' | 'Android' | 'Unknown'
  platformVersion: string
  isMobile: boolean
  /** Spoofed `navigator.languages` value (the first item is also used for `navigator.language`). */
  languages: ReadonlyArray<string>
}>

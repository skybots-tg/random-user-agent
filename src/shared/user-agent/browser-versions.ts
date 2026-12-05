/** Generate a random number between a range. */
const fromRange = (min: number, max: number): number => {
  min = Math.ceil(min)

  return Math.floor(Math.random() * (Math.floor(max) - min + 1)) + min
}

/** @link https://chromereleases.googleblog.com/search/label/Desktop%20Update */
export const chrome = (maxMajor?: number, majorDelta: number = 2): [major: number, full: string] => {
  const variants = {
    major: { min: 136, max: 138 }, // 👈 periodically we should update those values
    patch: { min: 6834, max: 7204 }, // 👈 same here
    build: { min: 85, max: 101 }, // 👈 and here
  }

  if (maxMajor) {
    variants.major.max = Math.max(maxMajor, 0)
    variants.major.min = Math.max(maxMajor - majorDelta, 0)
  }

  const major = fromRange(variants.major.min, variants.major.max)

  return [
    major,
    `${major}.0.${fromRange(variants.patch.min, variants.patch.max)}.${fromRange(variants.build.min, variants.build.max)}`,
  ]
}

/** @link https://www.mozilla.org/en-US/firefox/releases/ */
export const firefox = (maxMajor?: number, majorDelta: number = 2): [major: number, full: string] => {
  const variants = {
    major: { min: 138, max: 140 }, // 👈 periodically we should update those values
  }

  if (maxMajor) {
    variants.major.max = Math.max(maxMajor, 0)
    variants.major.min = Math.max(maxMajor - majorDelta, 0)
  }

  const major = fromRange(variants.major.min, variants.major.max)

  // ESR builds have their own version line (e.g. 140.x), so the "latest stable" major must never be
  // advertised as an ESR build - that combination does not exist in the wild.
  return [major, `${major}.0`]
}

/** @link https://en.wikipedia.org/wiki/Opera_version_history */
export const opera = (maxMajor?: number, majorDelta: number = 2): [major: number, full: string] => {
  const variants = {
    major: { min: 116, max: 119 }, // 👈 periodically we should update those values
    patch: { min: 5067, max: 5322 }, // 👈 same here
    build: { min: 16, max: 198 }, // 👈 and here
  }

  if (maxMajor) {
    variants.major.max = Math.max(maxMajor, 0)
    variants.major.min = Math.max(maxMajor - majorDelta, 0)
  }

  const major = fromRange(variants.major.min, variants.major.max)

  return [
    major,
    `${major}.0.${fromRange(variants.patch.min, variants.patch.max)}.${fromRange(variants.build.min, variants.build.max)}`,
  ]
}

/** Safari marketing versions (not the WebKit engine build, e.g. 26.1 - not 625.35). */
export const safari = (maxMajor?: number): [major: number, full: string] => {
  const variants = {
    major: { min: 26, max: 26 }, // 👈 periodically we should update those values
    minor: { min: 0, max: 2 }, // 👈 same here
    patch: { min: 0, max: 9 }, // 👈 and here
  }

  if (maxMajor) {
    variants.major.max = Math.max(maxMajor, 0)
    // Safari skipped versions between 18 and 26, so decreasing the major by `majorDelta` would
    // invent versions like 24.x / 25.x that never existed.
    variants.major.min = variants.major.max
  }

  const major = fromRange(variants.major.min, variants.major.max)

  return [
    major,
    `${major}.${fromRange(variants.minor.min, variants.minor.max)}${Math.random() < 0.3 ? `.${fromRange(variants.patch.min, variants.patch.max)}` : ''}`,
  ]
}

/** @link https://docs.microsoft.com/en-us/deployedge/microsoft-edge-relnote-stable-channel */
export const edge = (maxMajor?: number, majorDelta: number = 2): [major: number, full: string] => {
  const variants = {
    major: { min: 136, max: 138 }, // 👈 periodically we should update those values
    patch: { min: 2903, max: 3351 }, // 👈 same here
    build: { min: 99, max: 112 }, // 👈 and here
  }

  if (maxMajor) {
    variants.major.max = Math.max(maxMajor, 0)
    variants.major.min = Math.max(maxMajor - majorDelta, 0)
  }

  const major = fromRange(variants.major.min, variants.major.max)

  return [
    major,
    `${major}.0.${fromRange(variants.patch.min, variants.patch.max)}.${fromRange(variants.build.min, variants.build.max)}`,
  ]
}

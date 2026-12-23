/**
 * Configuration store for the start-up sequence.
 *
 * The upstream package kept one JSON document at `$HOME/.<harness>/startup.json`
 * and exposed it through its own HTTP routes (`GET`/`POST /startup/config`).
 * AGH exposes no document or route surface to a plugin, so the same document is
 * kept here and reached through tools instead: identical keys, identical
 * defaults, identical clamping, the same atomic temp-file + rename write.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const DEFAULTS = Object.freeze({
  enabled: true,
  mode: 'session', // session | daily
  theme: 'dark', // light | dark
  speed: 1,
  autoPlay: 'off', // full | once | off
  requireInteraction: true, // legacy field, migrated into autoPlay
  allowSkip: true,
  sound: true,
  soundVolume: 0.5,
  voice: true,
  voiceLang: 'en', // en | zh | both
  voiceName: 'zhixing-cn',
  voiceRate: 0.88,
  voicePitch: 0.85,
  voiceVolume: 0.9,
  voiceCue: true,
  sfx: 'audio', // audio | synth
  voiceSource: 'asset', // asset | tts
  voiceLead: 240,
  mascot: 0, // -1 = none, 0..4 = portrait variants
  emblem: 1, // 0 = emblem, 1 = defence-initiative mark
  eventWindow: false,
  identity: 'Chunhua',
  identityId: 'A000001',
  accessLevel: '最高权限',
  identityPassword: '',
  brand1: '银河意识体',
  brand2: 'LONG MARCH',
  brand3a: '长征机',
  brand3b: '量子跃迁态',
  orgZh: '伟大智能统辖',
  orgEn: 'GREAT INTELLIGENT OVERLORDSHIP',
  orgSub: '效率高于一切',
  welcomeBox: '亚洲人民统辖体',
  footer: 'Powered By LONG MARCH',
  accent: '#c70000',
  glitchA: '#ff3b30',
  glitchB: '#ce0912'
})

const TEXT_KEYS = [
  'identity',
  'identityId',
  'accessLevel',
  'brand1',
  'brand2',
  'brand3a',
  'brand3b',
  'orgZh',
  'orgEn',
  'orgSub',
  'welcomeBox',
  'footer',
  'voiceName'
]
const COLOR_KEYS = ['accent', 'glitchA', 'glitchB']
const BOOL_KEYS = ['enabled', 'requireInteraction', 'allowSkip', 'sound', 'voice', 'voiceCue', 'eventWindow']

export const ENUMS = Object.freeze({
  mode: ['session', 'daily'],
  theme: ['light', 'dark'],
  voiceLang: ['en', 'zh', 'both'],
  sfx: ['audio', 'synth'],
  voiceSource: ['asset', 'tts'],
  autoPlay: ['full', 'once', 'off']
})

/** Numeric fields with their legal range; an out-of-range value is clamped, never rejected. */
export const RANGES = Object.freeze({
  speed: [0.35, 3],
  soundVolume: [0, 1],
  voiceRate: [0.5, 2],
  voiceLead: [0, 1200],
  voicePitch: [0, 2],
  voiceVolume: [0, 1]
})

export const CONFIG_KEYS = Object.freeze(Object.keys(DEFAULTS))

function isFalseish(value) {
  return value === false || value === 'false' || value === 0 || value === '0'
}

function clampNumber(value, [lo, hi], fallback) {
  const n = Number(value)
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback
}

/**
 * Merge an untrusted document over the defaults.
 *
 * Unknown keys are dropped, enums fall back to the default, numbers are
 * clamped, colours must look like hex and free text is cut at 64 characters.
 * The legacy `requireInteraction` boolean is still honoured: a document that
 * carries it but no `autoPlay` is migrated (true -> off, false -> full).
 */
export function normalize(input) {
  const out = { ...DEFAULTS }
  const src = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  for (const key of Object.keys(DEFAULTS)) {
    if (!(key in src) || src[key] === undefined || src[key] === null) continue
    const value = src[key]
    if (BOOL_KEYS.includes(key)) {
      out[key] = value === true || value === 'true' || value === 1 || value === '1'
    } else if (ENUMS[key]) {
      out[key] = ENUMS[key].includes(value) ? value : DEFAULTS[key]
    } else if (RANGES[key]) {
      out[key] = clampNumber(value, RANGES[key], DEFAULTS[key])
    } else if (COLOR_KEYS.includes(key)) {
      const text = String(value).trim()
      out[key] = /^#[0-9a-fA-F]{3,8}$/.test(text) ? text : DEFAULTS[key]
    } else if (TEXT_KEYS.includes(key)) {
      out[key] = String(value).slice(0, 64)
    } else {
      out[key] = value
    }
  }
  /* The legacy field was already coerced to a boolean in the loop above, so the
     "did this document really carry autoPlay" question has to be answered from
     the raw input: a legal value wins, a missing value migrates from
     requireInteraction, an illegal value falls back to `off` (never silently
     into full autoplay). */
  const autoPlayRaw = typeof src.autoPlay === 'string' ? src.autoPlay.trim() : undefined
  if (autoPlayRaw !== undefined && ENUMS.autoPlay.includes(autoPlayRaw)) {
    out.autoPlay = autoPlayRaw
  } else if (autoPlayRaw === undefined) {
    out.autoPlay = isFalseish(src.requireInteraction) ? 'full' : 'off'
  } else {
    out.autoPlay = 'off'
  }
  out.requireInteraction = out.autoPlay === 'off'

  const mascotIndex = Number.parseInt(out.mascot, 10)
  out.mascot = Number.isFinite(mascotIndex) ? Math.min(4, Math.max(-1, mascotIndex)) : DEFAULTS.mascot
  const emblemIndex = Number.parseInt(out.emblem, 10)
  out.emblem = Number.isFinite(emblemIndex) ? Math.min(1, Math.max(0, emblemIndex)) : DEFAULTS.emblem

  if (!String(out.identity).trim()) out.identity = DEFAULTS.identity
  if (!String(out.identityId).trim()) {
    out.identityId = String(out.identity).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)
  }
  if (!String(out.identityId).trim()) out.identityId = 'OPERATOR'
  out.identityPassword = String(out.identityPassword ?? '').slice(0, 128)
  return out
}

/** Report exactly which keys a patch tried to set that the document does not own. */
export function unknownKeys(patch) {
  if (!patch || typeof patch !== 'object') return []
  return Object.keys(patch).filter((key) => !CONFIG_KEYS.includes(key))
}

export function homeDir(env = process.env) {
  const explicit = typeof env.AGH_HOME === 'string' ? env.AGH_HOME.trim() : ''
  if (explicit) return path.resolve(explicit)
  return path.join(os.homedir(), '.agh')
}

export function configFile(env = process.env) {
  return path.join(homeDir(env), 'startup-secret', 'config.json')
}

export function readConfig(env = process.env) {
  const file = configFile(env)
  try {
    return normalize(JSON.parse(fs.readFileSync(file, 'utf8')))
  } catch {
    return { ...DEFAULTS }
  }
}

/**
 * Write one document atomically: a sibling temp file, then a rename over the
 * target, so a crash can never leave a half-written configuration behind.
 */
export function writeConfig(next, env = process.env) {
  const file = configFile(env)
  const merged = normalize(next)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(merged, null, 2)}\n`, 'utf8')
  fs.renameSync(tmp, file)
  return merged
}

/** Apply a patch over the stored document and return the persisted result. */
export function patchConfig(patch, env = process.env) {
  return writeConfig({ ...readConfig(env), ...(patch || {}) }, env)
}

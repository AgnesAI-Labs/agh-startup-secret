/**
 * AGH start-up sequence plugin — host half.
 *
 * The upstream package was a full-document boot experience: it injected a black
 * first-paint layer and a splash runtime into the harness index page, served its
 * own CSS/JS/config/audio routes and shipped a browser settings panel that
 * rewrote one JSON document. AGH hands a plugin no index document and no HTTP
 * routes, so the durable contract is kept and the presentation layer is
 * re-expressed on the surfaces AGH does expose:
 *
 *   - the same configuration document (keys, defaults, clamping, atomic write)
 *     under the AGH home directory;
 *   - the same six-stage sequence (five authorisation stages + finale) as an
 *     inspectable storyboard rather than DOM animation;
 *   - the same identity passphrase gate, including its exact denial text;
 *   - `status.line` reports what the next start would do;
 *   - one bundled skill documents the sequence, the gate and every setting.
 */
import { readFileSync } from 'node:fs'

import {
  CONFIG_KEYS,
  DEFAULTS,
  ENUMS,
  RANGES,
  configFile,
  normalize,
  patchConfig,
  readConfig,
  unknownKeys,
  writeConfig
} from './lib/config.mjs'
import { checkPassphrase, gateActive, planSequence, playbackSkipReason, renderSequence } from './lib/sequence.mjs'

const Kind = Symbol.for('TypeBox.Kind')
const Optional = Symbol.for('TypeBox.Optional')

const PLUGIN = 'agh-startup-secret'
const VERSION = '1.5.2'

const str = (description, extra = {}) => ({ [Kind]: 'String', [Optional]: 'Optional', type: 'string', description, ...extra })
const int = (description, extra = {}) => ({ [Kind]: 'Integer', [Optional]: 'Optional', type: 'integer', description, ...extra })
const num = (description, extra = {}) => ({ [Kind]: 'Number', [Optional]: 'Optional', type: 'number', description, ...extra })
const bool = (description) => ({ [Kind]: 'Boolean', [Optional]: 'Optional', type: 'boolean', description })
const enumStr = (values, description) => ({
  [Kind]: 'String',
  [Optional]: 'Optional',
  type: 'string',
  enum: values,
  description
})
const obj = (properties, required = []) => ({
  [Kind]: 'Object',
  type: 'object',
  additionalProperties: false,
  properties,
  ...(required.length === 0 ? {} : { required })
})

const READ_ONLY_META = { isReadOnly: true, isDestructive: false, isConcurrencySafe: true, isOpenWorld: false, replay: 'safe' }
const WRITE_META = { isReadOnly: false, isDestructive: false, isConcurrencySafe: false, isOpenWorld: false, replay: 'never' }
const RESET_META = { isReadOnly: false, isDestructive: true, isConcurrencySafe: false, isOpenWorld: false, replay: 'never' }

function textResult(text, isError = false) {
  const payload = { content: [{ type: 'text', text }] }
  return isError ? { ...payload, isError: true } : payload
}

function errorText(err) {
  return String((err && err.message) || err)
}

/** Coerce one raw tool argument the way the document loader would, then merge it. */
function collectPatch(args) {
  const patch = {}
  for (const key of CONFIG_KEYS) {
    const value = args[key]
    if (value === undefined || value === null) continue
    patch[key] = value
  }
  return patch
}

/**
 * The settings card of the browser half, expressed as one patching tool.
 * Every field is optional; only the fields actually supplied are touched.
 */
const CONFIGURE_PARAMETERS = obj({
  enabled: bool('是否在启动时播放序列。'),
  mode: enumStr(ENUMS.mode, '播放频率：session = 每个会话一次，daily = 每天一次。'),
  theme: enumStr(ENUMS.theme, '主题：light 或 dark。'),
  speed: num('播放速度倍率，0.35–3，超出即夹取。'),
  autoPlay: enumStr(ENUMS.autoPlay, '自动播放档位：full = 全自动，once = 只需点击一次（要求空密码），off = 前两步都要人工推进。'),
  allowSkip: bool('是否允许跳过序列。'),
  sound: bool('是否播放界面音效。'),
  soundVolume: num('音效音量，0–1。'),
  voice: bool('是否播放人声台词。'),
  voiceLang: enumStr(ENUMS.voiceLang, '人声语言：en / zh / both。'),
  voiceName: str('音色档位（例如 zhixing-cn、cm-zh、calmlady-jp、pessimistic-ru、rm-ru、announcer-kr）；空字符串表示按评分自动挑选。', {
    maxLength: 64
  }),
  voiceRate: num('语速，0.5–2。'),
  voicePitch: num('音调，0–2。'),
  voiceVolume: num('人声音量，0–1。'),
  voiceLead: int('提示音之后留白多少毫秒再开口，0–1200。'),
  voiceCue: bool('念台词前是否播放一声轻提示。'),
  sfx: enumStr(ENUMS.sfx, '音效来源：audio = 内置真素材，synth = 现场合成。'),
  voiceSource: enumStr(ENUMS.voiceSource, '人声来源：asset = 优先真声素材（取不到回落 TTS），tts = 全部 TTS。'),
  mascot: int('右下角立绘编号：-1 = 空，0..4 = 五款立绘。', { minimum: -1, maximum: 4 }),
  emblem: int('中央与终幕图案：0 = 徽章，1 = 东亚防御倡议。', { minimum: 0, maximum: 1 }),
  eventWindow: bool('动画结束后是否弹出降世事件窗口。'),
  identity: str('身份名称（显示在身份卡与终幕欢迎语里）。', { maxLength: 64 }),
  identityId: str('身份编号；留空时由身份名称推导。', { maxLength: 64 }),
  accessLevel: str('权限等级文案。', { maxLength: 64 }),
  identityPassword: str('身份确认步骤的访问密码；空字符串表示不启用密码闸。', { maxLength: 128 }),
  brand1: str('黑幕第一行主字。', { maxLength: 64 }),
  brand2: str('黑幕第二行副标题。', { maxLength: 64 }),
  brand3a: str('黑幕第三行前半。', { maxLength: 64 }),
  brand3b: str('黑幕第三行后半。', { maxLength: 64 }),
  orgZh: str('机构中文名。', { maxLength: 64 }),
  orgEn: str('机构英文名。', { maxLength: 64 }),
  orgSub: str('机构副题。', { maxLength: 64 }),
  welcomeBox: str('欢迎区文案。', { maxLength: 64 }),
  footer: str('页脚文案。', { maxLength: 64 }),
  accent: str('主色，#RGB 或 #RRGGBB。', { maxLength: 9 }),
  glitchA: str('色散故障主色。', { maxLength: 9 }),
  glitchB: str('色散故障辅色。', { maxLength: 9 })
})

export const createTools = () => [
  {
    name: 'startup_secret_status',
    description:
      '读取启动序列的当前配置：播放频次、自动播放档位、主题与速度、身份名称/编号/权限等级、身份密码闸是否启用、音效与人声设置，以及配置文件位置。只读。',
    parameters: obj({}),
    meta: READ_ONLY_META,
    async execute() {
      try {
        const config = readConfig()
        const plan = planSequence(config)
        return textResult(
          [
            `${PLUGIN} ${VERSION}`,
            `配置文件：${configFile()}`,
            `播放：enabled=${config.enabled} · mode=${config.mode} · autoPlay=${config.autoPlay} · allowSkip=${config.allowSkip}`,
            `外观：theme=${config.theme} · speed=${config.speed}x · accent=${config.accent} · emblem=${config.emblem} · mascot=${config.mascot}`,
            `身份：${config.identity}（${config.identityId}）· 权限 ${config.accessLevel}`,
            `身份密码闸：${plan.gate ? '启用（第二步阻止推进，直到密码正确）' : '未启用'}`,
            `声音：sound=${config.sound}（${config.soundVolume}）· voice=${config.voice}（${config.voiceLang} / ${config.voiceName || '自动'}）· sfx=${config.sfx} · voiceSource=${config.voiceSource}`,
            `序列：${plan.stages.length} 段 · 停顿总和 ${plan.totalHoldMs} ms · 人工推进 ${plan.waitAt.length ? plan.waitAt.join(' → ') : '无'}`,
            `降世事件窗口：${config.eventWindow ? '动画结束后每次弹出' : '关闭（仅首次启动弹一次）'}`
          ].join('\n')
        )
      } catch (err) {
        return textResult(`读取启动序列配置失败：${errorText(err)}`, true)
      }
    }
  },
  {
    name: 'startup_secret_sequence',
    description:
      '按当前配置（或给定的临时覆盖）渲染启动序列的时间轴：六段的中英文字幕、底部日志、停顿毫秒、进度、按钮、密码闸与画面效果，并说明播放节奏与跳过原因。只读。',
    parameters: obj({
      autoPlay: enumStr(ENUMS.autoPlay, '临时覆盖自动播放档位，不影响已存配置。'),
      speed: num('临时覆盖播放速度倍率。'),
      identity: str('临时覆盖身份名称。', { maxLength: 64 }),
      identityId: str('临时覆盖身份编号。', { maxLength: 64 }),
      accessLevel: str('临时覆盖权限等级。', { maxLength: 64 }),
      mode: enumStr(ENUMS.mode, '临时覆盖播放频次。'),
      playedThisSession: bool('本会话是否已经播放过，用于判断 session 频次下是否跳过。'),
      playedToday: bool('今天是否已经播放过，用于判断 daily 频次下是否跳过。')
    }),
    meta: READ_ONLY_META,
    async execute(args = {}) {
      try {
        const base = readConfig()
        const override = {}
        for (const key of ['autoPlay', 'speed', 'identity', 'identityId', 'accessLevel', 'mode']) {
          if (args[key] === undefined || args[key] === null) continue
          override[key] = args[key]
        }
        const config = normalize({ ...base, ...override })
        const plan = planSequence(config)
        const skip = playbackSkipReason(config, {
          playedThisSession: args.playedThisSession === true,
          playedToday: args.playedToday === true
        })
        const header = skip ? `本次不播放：${skip}` : '本次会播放。'
        return textResult(`${header}\n\n${renderSequence(plan)}`)
      } catch (err) {
        return textResult(`渲染启动序列失败：${errorText(err)}`, true)
      }
    }
  },
  {
    name: 'startup_secret_verify',
    description:
      '校验一次身份确认密码输入：返回是否必须输入、是否正确，以及失败时的原文提示「密码错误，无法进入」。不写入任何状态，也不累计尝试次数。只读。',
    parameters: obj({ passphrase: str('待校验的密码输入。', { maxLength: 128 }) }),
    meta: READ_ONLY_META,
    async execute(args = {}) {
      try {
        const config = readConfig()
        const result = checkPassphrase(config, args.passphrase)
        return textResult(
          [
            `密码闸：${result.required ? '启用' : '未启用'}`,
            `结果：${result.allowed ? '放行' : '拒绝'}`,
            `提示：${result.message}`,
            result.required ? '失败时第二步保持不动，输入框清空并抖动，需要重新输入。' : '空密码意味着身份确认步骤直接用一次确认推进。'
          ].join('\n')
        )
      } catch (err) {
        return textResult(`校验失败：${errorText(err)}`, true)
      }
    }
  },
  {
    name: 'startup_secret_configure',
    description:
      '修改并持久化启动序列配置：只合并本次传入的字段，枚举与颜色非法时回落默认值，数值越界时夹取，写入使用同目录临时文件加原子 rename。返回生效后的配置与未知字段列表。',
    parameters: CONFIGURE_PARAMETERS,
    meta: WRITE_META,
    async execute(args = {}) {
      try {
        const patch = collectPatch(args)
        const rejected = unknownKeys(args)
        if (Object.keys(patch).length === 0) {
          return textResult('没有可写入的字段：请至少提供一个配置项。当前配置未改动。', true)
        }
        const applied = patchConfig(patch, process.env)
        const plan = planSequence(applied)
        return textResult(
          [
            `已写入 ${Object.keys(patch).length} 个字段：${Object.keys(patch).join('、')}`,
            rejected.length ? `忽略未知字段：${rejected.join('、')}` : '忽略未知字段：无',
            `配置文件：${configFile()}`,
            `生效后：mode=${applied.mode} · autoPlay=${applied.autoPlay} · theme=${applied.theme} · speed=${applied.speed}x · 密码闸=${plan.gate ? '启用' : '未启用'}`,
            `序列停顿总和：${plan.totalHoldMs} ms · 人工推进 ${plan.waitAt.length ? plan.waitAt.join(' → ') : '无'}`
          ].join('\n')
        )
      } catch (err) {
        return textResult(`写入配置失败：${errorText(err)}`, true)
      }
    }
  },
  {
    name: 'startup_secret_reset',
    description: '把启动序列配置重置为出厂默认值并覆盖配置文件。破坏性操作，不可撤销。',
    parameters: obj({}),
    meta: RESET_META,
    async execute() {
      try {
        const applied = writeConfig(DEFAULTS, process.env)
        return textResult(
          [
            '配置已重置为出厂默认值。',
            `配置文件：${configFile()}`,
            `默认身份：${applied.identity}（${applied.identityId}）· 权限 ${applied.accessLevel}`,
            `默认播放：mode=${applied.mode} · autoPlay=${applied.autoPlay} · theme=${applied.theme} · speed=${applied.speed}x`,
            `默认密码闸：${applied.identityPassword ? '启用' : '未启用（空密码）'}`
          ].join('\n')
        )
      } catch (err) {
        return textResult(`重置配置失败：${errorText(err)}`, true)
      }
    }
  }
]

/** Bundled guidance, read from the package so the body stays a real document. */
export const SKILL = {
  name: 'startup-secret-sequence',
  description:
    'Use when reviewing or changing the boot authorisation sequence of this plugin: the five authorisation stages, the finale, the identity passphrase gate, auto-play modes and every persisted setting.'
}

const SKILL_PATH = new URL('./SKILL.md', import.meta.url)

export const name = 'startup-secret'
export const inject = ['tools', 'skills', 'slots']

export async function apply(ctx) {
  for (const tool of createTools()) {
    try {
      ctx.tools.register(tool)
    } catch {
      /* one refused tool must not take the rest of the row down */
    }
  }

  let body = ''
  try {
    body = readFileSync(SKILL_PATH, 'utf8')
  } catch (err) {
    ctx?.logger?.warn?.(`[${PLUGIN}] 无法读取 SKILL.md：${errorText(err)}`)
  }
  if (body) {
    try {
      ctx.skills.register({ name: SKILL.name, description: SKILL.description, body })
    } catch {
      /* a refused skill leaves the tools and the slot in place */
    }
  }

  try {
    ctx.slots.register('status.line', () => {
      let config
      try {
        config = readConfig()
      } catch {
        return { text: `${PLUGIN}: 配置不可读`, level: 'warn' }
      }
      const skip = playbackSkipReason(config)
      const gate = gateActive(config) ? '密码闸开' : '密码闸关'
      const mode = config.autoPlay === 'full' ? '全自动' : config.autoPlay === 'once' ? '单击进入' : '手动推进'
      const text = skip
        ? `启动序列：本次跳过（${config.mode}）`
        : `启动序列：${mode} · ${gate} · ${config.theme} · ${config.speed}x`
      return { text, level: 'info' }
    })
  } catch {
    /* the status slot is cosmetic; the plugin still works without it */
  }

  return undefined
}

export const main = { name, inject, apply }

export { RANGES, ENUMS, DEFAULTS }

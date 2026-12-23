/**
 * The start-up sequence itself: five authorisation stages plus the finale.
 *
 * The stage table is the upstream one, field for field (`zh`, `en`, `say`,
 * `log`, `logEn`, `badge`, `action`, `btnZh`, `btnEn`, `hold`, `progress`, and
 * the `hex` / `reticle` / `assembleLogo` visual flags). What used to be drawn
 * by the browser half is rendered here as a text timeline, so the sequence can
 * be inspected, rehearsed and reviewed without a browser surface.
 */

export const STEPS = Object.freeze([
  Object.freeze({
    zh: '需要访问许可',
    en: 'ACCESS PERMISSION REQUIRED',
    say: 'Access permission required.',
    voiceAsset: 'line-1',
    log: '等待用户授权…',
    logEn: 'AWAITING OPERATOR CONSENT',
    badge: 'AUTHORIZATION',
    action: 'grant',
    btnZh: '授予访问权限',
    btnEn: 'GRANT ACCESS',
    hold: 900,
    progress: 0.34
  }),
  Object.freeze({
    zh: '身份资料确认',
    en: 'IDENTITY VERIFICATION',
    say: 'Identity verification.',
    voiceAsset: 'line-2',
    log: '核对身份资料…',
    logEn: 'MATCHING OPERATOR RECORD',
    badge: 'IDENTITY',
    action: 'confirm',
    btnZh: '确认身份',
    btnEn: 'CONFIRM IDENTITY',
    hold: 700,
    progress: 0.5,
    passphraseGate: true
  }),
  Object.freeze({
    zh: '接收访问需求',
    en: 'ACCESS REQUEST RECEIVED',
    say: 'Access request received.',
    voiceAsset: 'line-3',
    log: '接收访问需求，建立会话通道…',
    logEn: 'HANDSHAKE ESTABLISHED',
    badge: 'REQUEST',
    action: 'auto',
    hold: 1200,
    progress: 0.66,
    assembleLogo: true
  }),
  Object.freeze({
    zh: '开始读取权限',
    en: 'PERMISSION READ STARTED',
    say: 'Beginning permission read.',
    voiceAsset: 'line-4',
    log: '开始读取权限，索引工作区与会话…',
    logEn: 'READING PERMISSION SET',
    badge: 'READ',
    action: 'auto',
    hold: 1200,
    progress: 0.8,
    hex: true
  }),
  Object.freeze({
    zh: '读取完毕 · 核验通过',
    en: 'READ COMPLETE · VERIFIED',
    say: 'Read complete. Verification passed.',
    voiceAsset: 'line-5',
    log: '读取完毕，核验通过，权限已授予',
    logEn: 'PERMISSION AUTHORIZED',
    badge: 'VERIFY',
    action: 'auto',
    hold: 1600,
    progress: 0.93,
    reticle: true
  })
])

/** The finale is the sixth step: it carries no spoken line, only chime and reveal. */
export const FINALE = Object.freeze({
  badge: 'WELCOME',
  zh: '欢迎 {identity} 访问',
  en: 'WELCOME TO',
  log: '身份验证完成，会话已建立',
  logEn: 'IDENTITY VERIFIED · SESSION ESTABLISHED',
  progress: 1,
  hold: 780
})

/** The passphrase failure text the upstream gate shows on a wrong entry. */
export const GATE_DENIED_TEXT = '密码错误，无法进入'

const AUTO_PLAY_MODES = ['full', 'once', 'off']

/** Whether this stage stops and waits for the operator, under the given auto-play mode. */
export function waitsForOperator(step, autoPlay) {
  if (autoPlay === 'full') return false
  if (autoPlay === 'once') return step && step.action === 'grant'
  if (autoPlay === 'off') return !!step && (step.action === 'grant' || step.action === 'confirm')
  return true
}

/**
 * The passphrase gate sits on the identity stage. It is active only when a
 * passphrase is configured, and it is deliberately bypassed by the "click once"
 * auto-play mode, whose description promises a single click and no typing.
 */
export function gateActive(config) {
  const passphrase = String(config?.identityPassword ?? '')
  if (!passphrase) return false
  return String(config?.autoPlay ?? 'off') !== 'once'
}

/**
 * Check one passphrase entry against the configured one.
 *
 * Returns `{ required, allowed, message }`. Nothing is written, and no attempt
 * counter is kept — the upstream gate simply re-prompts and shakes the field.
 */
export function checkPassphrase(config, input) {
  if (!gateActive(config)) {
    return { required: false, allowed: true, message: '未启用身份密码，身份确认直接放行。' }
  }
  const typed = typeof input === 'string' ? input : input === undefined || input === null ? '' : String(input)
  if (typed === String(config.identityPassword)) {
    return { required: true, allowed: true, message: '密码正确，进入第三步。' }
  }
  return { required: true, allowed: false, message: GATE_DENIED_TEXT }
}

/** Why the sequence would not play at all, or an empty string when it plays. */
export function playbackSkipReason(config, { playedThisSession = false, playedToday = false } = {}) {
  if (!config?.enabled) return '配置里 enabled = false，本次不播放启动序列。'
  if (config.mode === 'session' && playedThisSession) return 'mode = session：本会话已经播放过一次，本次跳过。'
  if (config.mode === 'daily' && playedToday) return 'mode = daily：今天已经播放过，本次跳过。'
  return ''
}

function scale(ms, speed) {
  const factor = Number(speed)
  const safe = Number.isFinite(factor) && factor > 0 ? Math.min(3, Math.max(0.35, factor)) : 1
  return Math.round(ms / safe)
}

/**
 * Build the ordered stage list for one playback.
 *
 * `holdMs` is the upstream `hold` divided by the configured speed, exactly like
 * the browser half's `ms()` helper.
 */
export function planSequence(config) {
  const autoPlay = AUTO_PLAY_MODES.includes(config?.autoPlay) ? config.autoPlay : 'off'
  const identity = String(config?.identity ?? '').trim() || 'Chunhua'
  const stages = STEPS.map((step, index) => ({
    stage: index + 1,
    kind: 'step',
    badge: step.badge,
    zh: step.zh,
    en: step.en,
    log: step.log,
    logEn: step.logEn,
    action: step.action,
    button: step.action === 'auto' ? null : { zh: step.btnZh, en: step.btnEn },
    waits: waitsForOperator(step, autoPlay),
    gate: !!step.passphraseGate && gateActive({ ...config, autoPlay }),
    holdMs: scale(step.hold, config?.speed),
    progress: step.progress,
    visuals: [step.assembleLogo ? 'logo-assemble' : '', step.hex ? 'hex-waterfall' : '', step.reticle ? 'reticle-sweep' : ''].filter(Boolean),
    speaker: step.say,
    voiceAsset: step.voiceAsset
  }))
  stages.push({
    stage: STEPS.length + 1,
    kind: 'finale',
    badge: FINALE.badge,
    zh: FINALE.zh.replace('{identity}', identity),
    en: FINALE.en,
    log: FINALE.log,
    logEn: FINALE.logEn,
    action: 'auto',
    button: null,
    waits: false,
    gate: false,
    holdMs: scale(FINALE.hold, config?.speed),
    progress: FINALE.progress,
    visuals: ['glitch-reveal'],
    speaker: null,
    voiceAsset: null
  })
  const totalHoldMs = stages.reduce((sum, stage) => sum + stage.holdMs, 0)
  const waits = stages.filter((stage) => stage.waits).map((stage) => stage.badge)
  return {
    autoPlay,
    allowSkip: !!config?.allowSkip,
    theme: config?.theme === 'light' ? 'light' : 'dark',
    speed: Number(config?.speed) > 0 ? Math.min(3, Math.max(0.35, Number(config.speed))) : 1,
    identity,
    identityId: String(config?.identityId ?? ''),
    accessLevel: String(config?.accessLevel ?? ''),
    gate: gateActive({ ...config, autoPlay }),
    waitAt: waits,
    stages,
    totalHoldMs
  }
}

/** Render a plan as the plain-text storyboard used by the tools and the skill. */
export function renderSequence(plan) {
  const lines = []
  lines.push(`启动序列：${plan.stages.length} 段 · 主题 ${plan.theme} · 速度 ${plan.speed}x · 自动播放 ${plan.autoPlay}`)
  lines.push(`身份：${plan.identity}（${plan.identityId || '未设置编号'}）· 权限等级：${plan.accessLevel || '未设置'}`)
  lines.push(`停顿总和：${plan.totalHoldMs} ms（${(plan.totalHoldMs / 1000).toFixed(2)} s，仅计五步保持与终幕，不含黑幕与过场帧）`)
  lines.push(`身份密码闸：${plan.gate ? '启用' : '未启用'}${plan.waitAt.length ? ` · 需要人工推进：${plan.waitAt.join(' → ')}` : ' · 全自动，无人工推进'}`)
  lines.push('')
  for (const stage of plan.stages) {
    const progress = `${Math.round(stage.progress * 100)}%`
    lines.push(`${String(stage.stage).padStart(2, ' ')}. [${stage.badge}] ${progress.padStart(4, ' ')} · ${stage.holdMs} ms`)
    lines.push(`    ${stage.zh}`)
    lines.push(`    ${stage.en}`)
    lines.push(`    日志：${stage.log} / ${stage.logEn}`)
    if (stage.button) lines.push(`    按钮：${stage.button.zh} / ${stage.button.en}`)
    if (stage.gate) lines.push('    闸门：需要输入身份密码，错误时停留在本段并提示「' + GATE_DENIED_TEXT + '」')
    else if (stage.waits) lines.push('    闸门：等待一次确认（Enter / 空格 / 点击），allowSkip 时可跳过')
    if (stage.visuals.length) lines.push(`    画面：${stage.visuals.join('、')}`)
    if (stage.voiceAsset) lines.push(`    人声：${stage.voiceAsset} · ${stage.speaker}`)
    if (stage.kind === 'finale') lines.push('    人声：无（终幕只出和声钟与揭幕）')
    lines.push('')
  }
  return lines.join('\n').trimEnd()
}

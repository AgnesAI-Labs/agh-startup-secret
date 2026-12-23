/**
 * Author smoke test: register the plugin against a mock context and drive every
 * tool once. Run with `node test/smoke.mjs` (or `agh plugin test .`), then the
 * configuration written here lives in a throw-away AGH home.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const home = process.env.SMOKE_AGH_HOME || fs.mkdtempSync(path.join(os.tmpdir(), 'startup-secret-smoke-'))
process.env.AGH_HOME = home

const { apply } = await import('../index.mjs')

const tools = new Map()
const skills = []
const slots = new Map()
const ctx = {
  tools: { register: (tool) => tools.set(tool.name, tool) },
  skills: { register: (skill) => skills.push(skill) },
  slots: { register: (slot, fn) => slots.set(slot, fn) },
  logger: { warn: (message) => console.log(`warn: ${message}`) }
}

let pass = 0
let fail = 0
function check(label, ok, extra) {
  if (ok) {
    pass++
    console.log(`  ok   ${label}`)
  } else {
    fail++
    console.log(`  FAIL ${label}${extra === undefined ? '' : `  → ${extra}`}`)
  }
}

const call = async (name, args) => {
  const tool = tools.get(name)
  if (!tool) throw new Error(`tool ${name} is not registered`)
  const result = await tool.execute(args || {})
  const text = result.content?.[0]?.text ?? ''
  return { result, text }
}

await apply(ctx)

check('five tools registered', tools.size === 5, [...tools.keys()].join(','))
check('skill registered', skills.length === 1 && typeof skills[0].body === 'string' && skills[0].body.length > 500)
check('status slot registered', slots.has('status.line'))
for (const [name, tool] of tools) {
  const meta = tool.meta || {}
  for (const key of ['isReadOnly', 'isDestructive', 'isConcurrencySafe', 'isOpenWorld']) {
    check(`${name}.meta.${key} is boolean`, typeof meta[key] === 'boolean')
  }
  check(`${name}.meta is not read-only and destructive`, !(meta.isReadOnly && meta.isDestructive))
}

const status = await call('startup_secret_status')
check('status returns defaults', status.text.includes('Chunhua') && status.text.includes('密码闸：未启用'), status.text)

const configured = await call('startup_secret_configure', {
  identity: 'Chunhua',
  identityPassword: 'open-sesame',
  speed: 9,
  theme: 'neon',
  accent: 'red'
})
check('configure reports clamping', configured.text.includes('speed=3x'), configured.text)
check('configure rejects unknown theme', configured.text.includes('theme=dark'), configured.text)

const stored = JSON.parse(fs.readFileSync(path.join(home, 'startup-secret', 'config.json'), 'utf8'))
check('speed clamped in the document', stored.speed === 3, stored.speed)
check('colour fell back to the default', stored.accent === '#c70000', stored.accent)
check('passphrase persisted', stored.identityPassword === 'open-sesame')

const sequence = await call('startup_secret_sequence')
check('sequence renders six stages', sequence.text.includes('6 段') && sequence.text.includes('[WELCOME]'), sequence.text)
check('sequence gates the identity stage', sequence.text.includes('密码错误，无法进入'))

const denied = await call('startup_secret_verify', { passphrase: 'wrong' })
check('wrong passphrase denied', denied.text.includes('拒绝') && denied.text.includes('密码错误，无法进入'), denied.text)
const granted = await call('startup_secret_verify', { passphrase: 'open-sesame' })
check('right passphrase allowed', granted.text.includes('放行'), granted.text)

const once = await call('startup_secret_sequence', { autoPlay: 'once', speed: 1 })
check('once mode bypasses the gate', once.text.includes('密码闸：未启用') || once.text.includes('密码闸开') === false, once.text)

const reset = await call('startup_secret_reset')
check('reset restores defaults', reset.text.includes('出厂默认值'))
const afterReset = JSON.parse(fs.readFileSync(path.join(home, 'startup-secret', 'config.json'), 'utf8'))
check('reset cleared the passphrase', afterReset.identityPassword === '')

const slot = slots.get('status.line')()
check('status line reports the play mode', typeof slot.text === 'string' && slot.text.includes('启动序列'), slot.text)

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)

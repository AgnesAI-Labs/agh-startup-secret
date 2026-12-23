---
name: startup-secret-sequence
description: Use when reviewing or changing the boot authorisation sequence of agh-startup-secret: the five authorisation stages, the finale, the identity passphrase gate, auto-play modes and every persisted setting.
---

# Start-up authorisation sequence

The upstream package played a six-stage boot film in front of the harness: a
black first paint, an emblem, an over-exposed wash-out, a technical dossier
plate, five authorisation stages with an operator portrait, and a chromatic
glitch reveal. This plugin keeps the sequence definition, the settings document
and the passphrase gate, and renders the film as an inspectable storyboard.

## The six stages

| # | Badge | 中文主字 | English subtitle | Advance | Hold |
|---|---|---|---|---|---|
| 1 | `AUTHORIZATION` | 需要访问许可 | `ACCESS PERMISSION REQUIRED` | operator grants access | 900 ms |
| 2 | `IDENTITY` | 身份资料确认 | `IDENTITY VERIFICATION` | operator confirms identity (passphrase here) | 700 ms |
| 3 | `REQUEST` | 接收访问需求 | `ACCESS REQUEST RECEIVED` | automatic, logo draws itself | 1200 ms |
| 4 | `READ` | 开始读取权限 | `PERMISSION READ STARTED` | automatic, hex waterfall | 1200 ms |
| 5 | `VERIFY` | 读取完毕 · 核验通过 | `READ COMPLETE · VERIFIED` | automatic, reticle sweep | 1600 ms |
| 6 | `WELCOME` | 欢迎 `<身份名称>` 访问 | `WELCOME TO` | automatic, glitch reveal | 780 ms |

Every hold is divided by the configured `speed`. The finale carries a chime and
no spoken line; the five stages each carry one voice recording upstream, which
is not redistributed here.

## The passphrase gate

Only the identity stage stops a default run twice. When `identityPassword` is a
non-empty string:

- the identity stage does not advance until the entry matches exactly;
- a wrong entry shows `密码错误，无法进入`, clears the field, shakes it and keeps
  the stage where it is (there is no attempt limit and no lockout);
- `autoPlay = once` bypasses the gate on purpose, because that mode promises a
  single click and no typing.

`startup_secret_verify` evaluates exactly this rule without writing anything.

## Auto-play modes

- `full` — no stage waits, the whole film plays by itself.
- `once` — only stage 1 waits for one click; everything after it is automatic.
- `off` — stages 1 and 2 wait for the operator (Enter, space or a click).

## Settings

One JSON document holds every setting; a document that omits a key keeps the
default, an unknown key is dropped, an enum outside its list falls back to the
default, a number outside its range is clamped, and a colour must be `#rgb` or
`#rrggbb`-like hex. `startup_secret_configure` merges a patch, `startup_secret_reset`
restores the factory document, `startup_secret_status` reports the current one.

Playback frequency: `session` plays once per session, `daily` plays once per
calendar day, `enabled = false` disables the film entirely.

## Reviewing a change

1. Run `startup_secret_status` to see the stored document.
2. Run `startup_secret_sequence` to read the storyboard the next start would
   play; override `autoPlay`, `speed` or the identity fields to preview a change
   before persisting it.
3. Persist a change with `startup_secret_configure`, then re-run
   `startup_secret_sequence` and confirm the storyboard matches the intent.
4. If the change touches the gate, run `startup_secret_verify` with a correct
   and an incorrect entry and confirm the denial text is the upstream one.

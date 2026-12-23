# agh-startup-secret

长征机主题的启动序列插件（AGH 端口，源上游 1.5.2 版，两侧许可证一致，均为 MIT）。

黑幕徽章 → 过曝洗白 → 技术档案底板 → 五步访问授权（可选身份密码闸）→ 色散故障揭幕，共六段。
本包保留**序列定义、配置文档与访问闸规则**，把原来的整页动画改为可检查的文本分镜。

## 与上游的映射

| 上游 | 本包 |
| --- | --- |
| 向宿主页面注入黑幕、`splash.css`/`splash.js` 与 `/config`、`/asset-data.js` 路由 | AGH 不向插件开放 index 文档与 HTTP 路由，故不再有这两个面；同一条数据改由工具读写 |
| 上游自带的 `startup.json`（配套 JSON 与设置面板，GET/POST 读写） | `$AGH_HOME/startup-secret/config.json`，同一套默认值、同一套归一化与夹取规则、同样的临时文件 + rename 原子写 |
| 六段动画（五步 + 终幕） | `startup_secret_sequence` 输出的分镜：中英文字幕、底部日志、停顿毫秒、进度、按钮、画面效果、人声槽位 |
| 第二步身份密码闸（空密码即关闭；`once` 档跳过密码闸） | `startup_secret_verify`（只读校验，失败原文「密码错误，无法进入」） |
| 设置面板的各个开关 | `startup_secret_configure`（仅合并传入字段）/ `startup_secret_reset`（恢复出厂） |
| 右下角运行状态 | `status.line` 槽位报告下一次启动会怎么播 |
| 无 | 一份 `SKILL.md`，说明六段、闸门、自动播放三档与全部设置项 |

## 工具

- `startup_secret_status`（只读）——当前配置、密码闸状态、序列规模与配置文件位置。
- `startup_secret_sequence`（只读）——按当前或临时覆盖的配置渲染分镜，并说明本次是否跳过及原因。
- `startup_secret_verify`（只读）——校验一次身份密码输入。
- `startup_secret_configure`（写）——合并补丁、枚举/颜色回落默认、数值夹取、原子写。
- `startup_secret_reset`（破坏性写）——恢复出厂默认值。

## 自动播放三档

- `full`：六段全自动；
- `once`：仅第一段等一次点击，且按设计跳过身份密码闸；
- `off`：第一、二段都要人工推进（Enter / 空格 / 点击），此时密码闸生效。

`allowSkip` 打开时每一步都可以跳过。播放频次 `session` 每会话一次、`daily` 每天一次，
`enabled = false` 完全不播。

## 未随包分发的内容

上游的 43 份 mp3 人声与音效素材、四张截图与一张预览 gif 不在本包内：这些录音与图像来自作者自己的
二次创作素材，跨出上游 MIT 声明的范围后不再转发。设置项 `sfx`、`voiceSource`、`voiceName`、
`voiceLead`、`voiceCue` 仍被完整保存与回显，只是没有对应的音频文件。

## 验证

- `node test/smoke.mjs` 用 mock 上下文驱动全部五个工具与状态槽位，覆盖夹取、颜色回落、密码闸、重置，42 项断言全过。
- `node <factory>/tools/sandbox-verify.mjs --self-check --candidate . --source <task>/source` 见构建记录。

## 授权

MIT，见 `LICENSE`（与上游 `package.json` 的 `license` 字段一致）。

<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:1e293b,50:334155,100:0f172a&height=165&section=header&text=dsh-closure-pet&fontSize=44&fontColor=f8fafc&animation=twinkling" alt="dsh-closure-pet banner" width="100%" />
<br />

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)
[![Runtime: DeepSeek Harness](https://img.shields.io/badge/Host-DeepSeek%20Harness-0ea5e9?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness)
[![Video: WebM VP9-Alpha](https://img.shields.io/badge/Media-WebM%20VP9--Alpha-10b981?style=flat-square)](#效果预览)
[![Voice: Ark Pixel + OGG](https://img.shields.io/badge/Assets-Ark%20Pixel%20%2B%20OGG-f59e0b?style=flat-square)](#语音与文案)
[![Tests](https://img.shields.io/badge/Tests-node%20--test-6366f1?style=flat-square)](#开发与验证)

</div>

给 DeepSeek Harness 界面加一只可露希尔桌宠：透明视频动作切换、像素风格气泡、实时计费与余额提醒，以及可编辑的台词与语音。

<div align="center">
  <img src="docs/preview/hero-card.png" alt="可露希尔桌宠实际运行预览" width="600" />
</div>

> [!WARNING]
> **版权与使用边界**：本插件属于个人二次创作，角色形象取自《明日方舟》游戏截图，音效借用自游戏内音频，相关权利归原权利人所有；自行制作的透明动画与本仓库代码可按 MIT 许可证使用，但角色形象、音效及衍生素材**仅限个人本机娱乐使用**，对外再分发前请自行确认权利。字体使用 **Ark Pixel**（遵循 SIL OFL 1.1，见 `assets/fonts/OFL.txt`）。完整说明见 [`NOTICE.md`](NOTICE.md)。

---

## 快速开始

> **升级到 DSH 0.3 后**，请检查当前 profile 的 `dsh.profile.bundles` 是否包含 `dsh-closure-pet`，然后完整退出并重启 DSH 进程。

### 1. 从仓库安装

在 **Plugins → Add plugin** 中填入仓库地址：

```text
[https://github.com/fengshiyangrouguan/dsh-closure-pet](https://github.com/fengshiyangrouguan/dsh-closure-pet)
```

或者手动编辑对应 profile 的 `package.json`，添加依赖并将插件名写入 `dsh.profile.bundles`：

```json
{
  "dependencies": {
    "dsh-closure-pet": "github:fengshiyangrouguan/dsh-closure-pet"
  },
  "dsh": {
    "profile": {
      "bundles": ["dsh-closure-pet"]
    }
  }
}
```

### 2. 本地开发安装

将依赖指向本地目录，同样需要加入 `dsh.profile.bundles`：

```json
{
  "dependencies": {
    "dsh-closure-pet": "link:<本地路径>/dsh-closure-pet"
  },
  "dsh": {
    "profile": {
      "bundles": ["dsh-closure-pet"]
    }
  }
}
```

### 3. 卸载方式

1. 在插件管理中停用插件（客户端 bundle 会随之卸载；若改过宿主代码，按需重启 DSH）。
2. 从 profile 的 `dependencies` 和 `dsh.profile.bundles` 中删除 `dsh-closure-pet`。
3. 如需清理配置与当日花费记录，可手动删除 `$DSH_HOME/.dshcl.json`。

### 4.其他平台的兼容安装
- **Antigravity 移植版**：见独立分支 [`agy-closure-pet`](https://github.com/fengshiyangrouguan/dsh-closure-pet/tree/agy-closure-pet)，安装与卸载说明见该分支仓库。

---

## 核心功能

### 动画状态机与表现

* **基础状态与转场**：内置 `idle`、`sad`、`think` 三种基础状态，均配有独立 `loop`、`enter` 与 `exit` 槽位。状态切换通过 `Sad_Begin` / `Think_Begin` 正放进入、倒放退出，`sad` 与 `think` 之间经由 `idle` 中转，跨多段转场时自动调整倍速，离开 `idle` 前会等当前循环走完一轮。
* **事件与通知联动**：监听 `agent/assistant-stream`、`tools/result`、`agent/error`、`agent/status`、`session/event`（`assistant/message` 计费、`turn/end` 结束）及每 60 秒一次的账户余额轮询。事件可绑定单段或多段视频（均匀随机抽取），并携带 `notice` 实例动态组装文案与气泡。
* **待审核提醒**：DSH 发出授权请求时，气泡显示等待审核的提醒语，默认是「博士！有文件需要您签字确认一下哦」，随后显示对应的工作区、会话和一行操作摘要。文件操作以文件名显示，完整授权内容可在会话中查看。提醒在请求结束后收起。有多项时，气泡显示待处理数量，从最早的一项开始提示。提醒语可在设置中自定义。
* **开屏检定**：拿到 `/state` 后默认延迟 5 秒（可通过 `localStorage['dshcl-startup-delay']` 调整）执行一次峰谷检定，走常规事件管线触发 `peak_time` 或 `valley_time`，若余额偏低则将 `lowBalance`（优先级 20，纯文本通知）排入队列提示。
* **独立状态机**：取消历史跨函数状态标记（如 `talkLock`、`startupHold`、`enteringSad`、`afterOverlay`），统一由单一 active 片段、`seq` 与纯 `resolve()` 驱动。详细设计见 [`docs/state-machine.md`](docs/state-machine.md)。

### 计费、峰谷时段与余额提醒

* **计费公式**：按 `assistant/message` 的 `usage` 计算单条消息花费：
  $$\text{花费} = \text{cacheRead} \times \text{谷/峰价} + \text{input} \times \text{未命中价} + \text{output} \times \text{输出价}$$
  价目（每百万 token，`[谷价, 峰价]`）内置于 `lib/index.js`，当日累计花费与设置一并持久化至 `$DSH_HOME/.dshcl.json`。
* **峰谷判定（北京时间）**：
  * **峰价时段**：工作日 `09:00–12:00`、`14:00–18:00`。
  * **谷价时段**：其余时间、周末及法定节假日全天。
* **节假日表维护**：闭区间表位于 `lib/index.js` 的 `HOLIDAY_RANGES`（当前收录 2026 全年与 2027 推定日期）。官方公布次年调休安排后更新对应区间即可；未收录年份会退化为仅按工作日与周末计算，此时 `/state` 中 `holidaysOutdated` 会置为 true 以便提醒更新。

### 语音与文案

* **预生成语音**：中文原台词与日语翻译均预生成为 OGG 文件存放于 `assets/voice/`，通过 `manifest.json` 映射至中文原文。开启语音后气泡按 **语音时长 + 2 秒** 停留，无语音时按可见字符数计算（最短 4.2 秒），运行时无需加载 CosyVoice。
* **可编辑台词库**：DSH 设置页支持调整余额不足阈值、闲时对话间隔，并分别维护 `Idle`、`Sad_Idle`、`Think_Idle` 闲时池及各事件对话池（初始值来自 `assets/src/config/dialogues.json`）。

### 交互、设置与运行开销

* **拖拽防误触锁定**：按下桌宠后在 window 捕获阶段拦截 `pointerdown`、`mousedown`、`selectstart`、`dragstart`，为 `<html>` 加上 `dshcl-dragging` 样式（`user-select:none`、`cursor:grabbing`），并铺设 `#dsh-closure-pet-drag-shield` 遮罩层防止点穿或被 iframe 抢焦点；松手后吞掉单次合成 `click`，失焦、切后台或 `pointercancel` 时自动清理。
* **桌面右键设置**：首页顶部可操作番茄钟，下方按「计时时长」「到点提醒」「挂牌显示」「外观与气泡」「声音与语音」进入副面板。支持镜像翻转、桌宠缩放大小、吸附强度（`0%–200%`，`0%` 关闭）、气泡开关、**气泡字号调整**（`50%–100%`，`100%` 为现版默认字号上限；小 / 中 / 大 = `50% / 75% / 100%`，滑杆逐 `1%` 连续可调；气泡宽高随字号与内容自动适应）、分级字体排版（默认开启）、透明度、音效开关/音量，以及语音开关、语言（中文/日语）与独立音量。入口与完整设置项见[设置入口](#设置入口)。
* **硬件状态挂牌**：默认显示 CPU、内存与 GPU 占用率。右键设置里的「挂牌显示 → 选择硬件指标」可逐项勾选，例如最忙逻辑核、可用内存、显存、温度、频率、功耗和风扇。指标超出宽度时自动换行。面板和挂牌只显示可读取的指标，GPU 读数取决于 NVIDIA 驱动。开启「固定挂牌位置」后，拖动到挂牌碰到窗口边缘时桌宠也会停下。清空指标、关闭挂牌、页面隐藏或切换到屏保时停止周期采样。
* **轻量渲染**：角色由浏览器直接解码 `888×748` 的 WebM VP9-Alpha 视频，不再逐帧重绘，也不依赖 WebGPU；页面隐藏时暂停视频播放，并将状态轮询间隔从 1 秒放宽至 5 秒。

### 常驻时间挂牌

右键桌宠，选择「挂牌显示」，分别开关「日程挂牌」「番茄钟挂牌」和「硬件挂牌」。前两项默认开启，共用「挂牌位置」和「固定挂牌位置」。只开时间挂牌时不轮询硬件。

* 日程显示下一次上班、休息或下班的目标时刻（24 小时制），下方按时、分、秒倒计时。当天结束或全天休息时显示「已下班」或「休息日」。
* 番茄钟显示当前阶段和剩余分、秒，待机时显示预设专注时长。点击圆形按钮即可开始、暂停或继续，外圈显示本轮进度。隐藏挂牌不会停止计时。

### 番茄钟

右键桌宠，点击顶部的「开始专注」。默认专注 25 分钟，结束后自动短休 5 分钟，今天每完成 4 轮改为长休 15 分钟。休息结束后手动开始下一轮。空闲时可在「计时时长」分别调整三种时长（1–120 分钟）。

计时期间点击桌宠可查看剩余时间，右键可暂停、继续、重置或跳过休息。计时进度保存在当前客户端，刷新后按截止时间恢复。DSH 网页和桌面副窗分别计时，应用退出时不会在后台响铃。

右键桌宠，选择「到点提醒」，可分别开启以下功能。点击「预览专注结束」可体验当前设置，预览会触发已启用的提示，不会改变计时进度或今日轮数。

* **庆祝动作**在专注结束时播放庆祝片段，休息结束时播放开心片段。
* **番茄钟气泡**默认 7.5 秒后收起，开启「点击确认后收起」可保留到点击「知道了」。待审核消息优先，审核结束后恢复最新的到点提示。确认不会暂停计时。
* **到点铃声**可独立调节音量，选择响 1、2 或 3 次。点击气泡会停止剩余铃声。首次使用沿用原有音效和气泡偏好。
* **中文语音播报**使用系统本地普通话语音，音量跟随「声音与语音 → 语音音量」。没有可用声音时该项不可选。
* **系统通知**在桌面副窗使用系统原生通知，网页端首次开启时申请浏览器通知权限。系统勿扰模式可能阻止显示。语音和系统通知默认关闭，提醒偏好按客户端保存。

### 每周作息

在 **DSH 设置 → 可露希尔桌宠 → 气泡内容** 打开「显示时间与倒计时」，也可在桌宠右键面板的「外观与气泡」中选「日程」。

* **每天相同** 沿用原来的下班时间，默认为 `17:30`。
* **按星期设置** 可分别编辑周一至周日。星期按钮下方显示当天总工时。上午、下午、晚上可单独启用并设置起止时间，全部取消即为休息日。修改自动保存，切回「每天相同」会保留每周作息。
* 用「复制到其他天」选定目标日期后确认，可以只覆盖指定几天。每段须在当天结束，各段按时间先后排列，不能重叠。

日程按设备本地时间计算。工作时倒计时到本段结束，最后一段显示距下班时间。休息期间显示距下一段开始的时间。账单模式和待审核提醒不受影响。

### 设置入口

桌宠有两套设置，入口和用途不同：

| 入口 | 打开方式 | 主要设置项 |
|---|---|---|
| 桌宠右键面板 | **右键点击桌宠本体** | 顶部操作番茄钟，下方分为「计时时长」「到点提醒」「挂牌显示」「外观与气泡」「声音与语音」。含镜像翻转、桌宠大小、吸附强度、气泡开关、气泡字号（小 / 中 / 大三个挡位与连续滑杆，宽高自动适应）、分级字体排版、透明度、音效开关/音量、语音开关、语音语言（中文/日语）、语音音量、硬件挂牌开关、挂牌内容、位置（下方/上方）与固定挂牌位置；底部还有「重置位置」和「完成」。副面板自动避开窗口边缘，窄屏点击「返回」回到首页。 |
| DSH 设置页 | **DSH 设置 → 可露希尔桌宠**（不是右键面板） | **桌宠总开关与显示范围（DSH 窗口内 / 桌面全局，二选一）**；气泡字号与分级排版；每轮工作任务结束提示语；待审核提醒提示语；点击互动固定显示充值余额的触发概率与余额提示语；余额不足阈值、闲时对话间隔、闲时对话触发概率；`闲时随机` / `悲伤时随机` / `思考时随机` 三份闲时对话池；到账、峰时、谷时、余额不足、对话中断、出错、工具成功等特殊事件对话池；点击交互对话池（`通用池` + `闲时交互` / `悲伤时交互` / `思考时交互`）；底部「关闭」 |

点击交互时，从**通用池 + 当前基础状态对应的状态池**合并抽取：`Idle` 状态用 `interactIdle`，`Sad_Idle` 用 `interactSadIdle`，`Think_Idle` 用 `interactThinkIdle`。三个状态池最初是从对应闲时对话池增量复制的，可以分别编辑。

右键面板适合临时的显示与声音调整；DSH 设置页适合低频的计费阈值、闲时节奏和台词库维护。除按客户端保存的番茄钟偏好和进度外，设置会写入 `$DSH_HOME/.dshcl.json`。

### 单桌宠与显示范围（v3.9）

* **只有一个桌宠，两处互斥**：DSH 设置 → 可露希尔桌宠 →「桌宠」保留了唯一总开关「启用桌宠」，并在下方二选一：**DSH 窗口内**只显示窗口内的桌宠，**桌面全局**只显示系统置顶透明桌面桌宠。开启任意一处时另一处不会出现；关闭总开关则两处都不显示。
* **切换范围由宿主确认**：从窗口切到桌面时会先隐藏窗口内桌宠，再启动桌面桌宠；从桌面切回窗口时会等宿主确认桌面进程已退出后才显示窗口内桌宠。快速连点只保留最后一次选择。选择桌面全局并离开 DSH 时桌面桌宠仍可保留，再次打开 DSH 会确保其运行；桌面进程启动失败时仅在后台按冷却时间自动重试，切回窗口或关闭总开关后不再重试。
* **升级默认回到 DSH 窗口内**：v3.8 及更早的 `enabled`（窗口内）与 `desktopWindow`（桌面副窗）双开关只用于迁移总开关——任一为开总开关即为开启，两者都关则保持关闭。旧配置升级后的显示范围统一默认为「DSH 窗口内」，之后由你在设置页选择是否改为「桌面全局」。保存新配置时写入 `enabled` 与互斥的 `displayScope`（`window` / `desktop`），不再保存/识别 `desktopWindow`。配置写入串行排队，最后一次选择不会被较早的写请求覆盖；旧的 `/desktop/start`、`/desktop/stop` 调用只操作总开关，不改变显示范围。
* **桌面桌宠与窗口内体验一致**：桌面桌宠读取宿主经本机回环助手推送的同一份实时状态快照（默认每 `500ms` 推送，请求超时 `1000ms`，超过 `5000ms` 未更新则回退为空闲态；仅总开关开启且范围为桌面时推送）。因此点击回应、按概率固定显示 DeepSeek 充值余额、以及谷时点击桌宠出现的 `-99%` 像素弹窗动画，在桌面全局模式下都与窗口内一致。点击、余额气泡与弹窗均只作用于当前显示的那一只桌宠。

### 气泡字号自适应、固定提示与点击余额彩蛋（v3.6–v3.7）

* **只调字号，气泡自动伸缩**：已取消宽度、高度两个独立调节项。只保留 `bubbleFontSize` 一项：`100%` 等于 3.4.x 的默认字号并作为上限，`小 = 50%`、`中 = 75%`、`大 = 100%` 是三个固定挡位，滑杆在 `50%–100%` 间按 `1%` 连续可调。字号同时缩放字形、行高、内边距、圆角、尾巴与折行宽度，最终气泡宽高由排好的全部文字内容反推——字号越小，气泡整体越小；文字越多，气泡越高/越宽。右键面板点「完成」收起后预览外观；DSH 设置页的滑杆改动即时生效。
* **自动换行、完整显示**：不再设置固定高度或滚动容器，不显示滚动条/滚动提示，也不用滚轮。全部对话行都会渲染并撑开气泡（审核提醒也完整换行，不再单行省略）。自动换行遵守标点禁则：Unicode 标点/符号不会出现在新行行首（连续标点会一起留在上一行；开括号、开引号不会悬在行尾；英文尽量保持单词完整；显式换行后的句首标点并回上一行，隔着空行也如此）。极端长文、极小窗口或高密度连续标点（如连续的 `！！！`）下会先利用视口宽度重排，仍放不下时自动缩小完整排版的字号，保证整只气泡与全部文字都在视口内一次显示；这种情况不会用截断或滚动代替。窗口尺寸变化时正在显示的气泡（包括固定余额气泡）会立即重排。
* **每轮工作任务结束提示固定显示**：每轮 `turn/end` 正常完成（`kind = completed`）时默认显示：`博士！工作完成了！一共消费&任务消耗金额&，欢迎下次光临哦~`，其中 `&任务消耗金额&` 会替换为本轮实际花费。宿主按 **会话身份 + 轮次号** 分桶累计进行中的花费，并在收到 `turn/end` 的瞬间只把对应桶的金额冻结进事件快照 `turnEnds[]`：并发会话、子 Agent 即使轮次号相同也互不串账；前端逐条补发，因此两个轮次落进同一轮询窗口也会各弹一次，下一轮已计费不会改写上一轮金额，零消费的新一轮显示 `¥0.00` 而不是重复上一轮。金额以人民币两位小数展示，如 `¥0.12`；占位符可多次出现。可在 **DSH 设置 → 可露希尔桌宠 → 每轮工作任务结束提示 → 本轮结束提示语** 自定义，最长 200 字符，也可写不含占位符的任意文案；留空表示不弹本轮结束气泡。和余额提示一样，已完成提示会固定显示到点击气泡或右上角的 `×` 收起，不会被普通通知、点击台词或自动收起计时覆盖；下一条完成提示会更新当前固定内容，固定余额与完成提示也可互相替换为最新一条。审核提醒仍在显示时，期间到达的最新完成提示会暂存，待审核结束后继续固定显示（并覆盖此前固定内容）；若没有新的完成提示，则恢复审核前的固定气泡或收起。非正常完成仍走原来的「对话中断」提示。
* **审核提醒提示语可自定义（v3.7）**：任务中收到需要用户确认的权限申请时，气泡默认显示「博士！有文件需要您签字确认一下哦」，随后保留原有工作区、会话、操作摘要和多项数量提示。可在 **DSH 设置 → 可露希尔桌宠 → 待审核提醒提示语 → 审核提示语** 修改，最长 120 字符，支持多行；留空恢复默认提示语。已显示的审核气泡会即时刷新文案，审核提醒的优先级与临时让位/恢复固定气泡的行为保持不变。
* **固定显示充值余额**：每次点击桌宠产生互动时，先按设定概率（默认 `5%`，设置页可填 `0–100%`，`0` 关闭、`100` 每次触发）判定。命中且最新余额快照可用时，气泡会固定显示 **DeepSeek 账户的充值余额**（余额接口中充值钱包的合计 `balance.recharge`，不含赠送额度）；金额放第一行，宽度不足时自动缩小以保持单行完整显示，下方依次是账户说明与可自定义的提示语（默认「博士，这是你的充值余额！」；可留空，最长 120 字符）。气泡尺寸与字号自适应规则同样适用于该固定气泡。金额随余额轮询刷新，普通通知、点击台词和自动收起计时都不能覆盖它；点击气泡、右上角的 `×` 关闭按钮（原生按钮，可键盘聚焦）或设置页的「预览充值余额气泡」都能立即查看/收起。审核提醒到来时固定气泡临时让位，审核结束后自动恢复（若审核期间有完成提示到达，则显示最新的完成提示）。余额未同步、未登录或读取失败时不触发彩蛋并回退到普通点击台词，不会显示错误的 `0`；若展示期间余额刷新失败，则保留上次金额并标「未刷新」。
* **兼容旧配置**：旧版 `bubbleScale`（`50%–200%`）会按新上限收敛后仅映射到字号；v3.5 的 `bubbleWidth` / `bubbleHeight` 会被忽略并从新保存的配置中移除。旧的 `dialogues.turnEnd` 对话池不再驱动本轮结束气泡（数据保留、避免误删），新版请使用独立的 `turnEndMessage` 设置。

---

## 效果预览

<div align="center">

<img src="docs/preview/state-transition.gif" alt="idle / sad / think 状态与转场" width="360" />

<img src="docs/preview/bubble-settings.gif" alt="像素气泡、计费提示与右键设置面板" width="640" />

<img src="docs/preview/interaction.gif" alt="点击交互与事件反馈" width="360" />

</div>

- **状态与转场**：`idle` / `sad` / `think` 基础状态，以及 `Sad_Begin` / `Think_Begin` 的正放进入、倒放退出衔接。
- **气泡、计费与设置**：像素气泡展示余额、当日花费、峰谷价与随机台词；右键面板可调镜像、大小、吸附、气泡、透明度、音效和语音。
- **交互与事件**：点击触发 `interact`，到账、峰谷、低余额等事件按优先级排队播放并弹出对应提示。

---

## 项目结构

```text
├── cordis.patch.yml            # Cordis bundle 入口配置
├── docs/
│   ├── state-machine.md        # 状态机设计稿、状态表、优先级与测试矩阵
│   └── preview/                # README 预览截图与动图（无头浏览器实际截图 + 当前动画素材）
├── lib/
│   ├── index.js                # 宿主装配入口与计费/节假日常量
│   ├── store.js                # 运行时状态、花费累计、持久化与余额轮询
│   ├── events.js               # DSH 事件监听与分发
│   ├── routes.js               # HTTP 路由（/ping、/state、/config、/hardware、/assets/*）
│   ├── hardware.js             # CPU / 内存 / GPU 采样（nvidia-smi 可选，失败降级）
│   ├── period.js               # 峰谷时段判定（北京时间）
│   ├── billing.js              # 计费价目与单条消息花费计算（纯函数）
│   └── client.js               # esbuild 打包生成的自包含客户端 bundle（勿手改）
├── assets/
│   ├── src/                    # 客户端源码（打包进 lib/client.js）
│   │   ├── client-entry.js     # bundle 入口，注册 factory / slot
│   │   ├── main.js             # DOM、位置、交互与模块装配
│   │   ├── core/               # 常量、日志、设置读写与持久化
│   │   ├── shared/             # 前后端共享协议与设置归一化
│   │   ├── render/             # 静态命中区掩码与 A/B 双缓冲透明视频播放器
│   │   ├── anim/               # 片段库、状态注册表、状态机、运行时与 notice 类
│   │   ├── config/dialogues.json # 默认对话池配置
│   │   ├── ui/                 # 布局、设置面板、像素气泡、DSH 设置页、谷价贴画、硬件挂牌
│   │   ├── input/drag.js       # 点击、拖拽锁定与右键交互
│   │   └── io/state.js         # 宿主状态轮询与事件分发
│   ├── video/                  # 888×748 WebM VP9-Alpha 透明动画素材
│   ├── fonts/                  # Ark Pixel 12px 字体与 OFL 声明
│   └── audio/                  # click / fail / coin / turnfail 音效（Opus 56k）
└── tests/                      # node --test 单元测试与接线验证
```

---

## 开发与验证

### 改动生效对照

| 改动范围 | 生效方式 |
|---|---|
| `assets/src/**` | 执行 `npm run build:client` 后刷新页面（`Ctrl+R`） |
| `assets/video/**`、`assets/audio/**`、`assets/fonts/**` | 刷新页面（`Ctrl+R`） |
| `lib/index.js` 及其他 `lib/*.js`（除 `lib/client.js`） | 在插件管理中停用再启用以重新导入模块 |
| `lib/client.js` | 由 `npm run build:client` 自动生成，不手动修改 |
| `cordis.patch.yml` | 重启 DSH |

> 客户端 bundle 由 DSH 通过 `/plugins/dsh-closure-pet/client.js` 提供；启用或停用插件通常无需整页刷新，但修改前端源码后必须先重新构建 bundle 再刷新页面。

### 运行测试

```bash
node --test "tests/*.test.mjs"
```

测试套件覆盖以下内容：

* `tests/recharge-pin.test.mjs`：设置归一化、旧配置迁移、本轮结束文案/占位符替换、`turn-complete` 队列与冻结金额、状态接线、概率判定、点击彩蛋管线
* `tests/bubble-features.test.mjs`：仅字号/无宽高、50/75/100 挡位与任意百分比、字号驱动气泡宽高自适应、长对话完整显示、审核换行、固定余额、极大金额、极端长文小窗口视口适配
* `tests/text-wrap.test.mjs`：中文/英文/括号引号/连续标点的安全换行规则与随机模糊测试
* `tests/turn-end.test.mjs`：宿主 `turn/end` 的金额原子快照、零消费新一轮、多次结束保留与 64 条有界队列
* `tests/panel-settings.test.mjs`：右键面板仅保留字号控件、挡位高亮、滑杆逐 % 调整、点「完成」后预览与重新打开同步
* `tests/settings-page.test.mjs`：DSH 设置页字号控件、本轮结束提示语、概率/提示语控件与局部配置保存
* `tests/persistence.test.mjs`：宿主读取、迁移、去除旧宽高字段并写回 `.dshcl.json`
* `tests/unified-display.test.mjs`：单一总开关与互斥显示范围、旧双开关配置迁移、并发配置写入、窗口/桌面切换排队、渲染实例可见性（桌面实例在桌面范围保持显示、窗口实例隐藏）、实时状态中继仅在桌面模式启用、桌面启动失败自动重试、关闭后不重试
* `tests/settings-display-scope.test.mjs`：设置页窗口/桌面范围切换的乐观隐藏、宿主确认后才显示窗口桌宠、失败回滚、快速连点仅保留最后选择
* `tests/desktop-helper-state.test.mjs`：桌面助手配置只读归一化、受限的桌面端配置保存、实时状态中继与过期回退

---

## 仓库趋势与贡献者

<div align="center">

[![Star History Chart](https://api.star-history.com/svg?repos=fengshiyangrouguan/dsh-closure-pet&type=Date)](https://star-history.com/#fengshiyangrouguan/dsh-closure-pet&Date)

<br />

<a href="https://github.com/fengshiyangrouguan/dsh-closure-pet/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=fengshiyangrouguan/dsh-closure-pet" alt="Contributors" />
</a>

</div>

### 参与贡献（All Contributors）

欢迎提交 Issue 或 Pull Request 完善状态机、计费适配、文档或测试用例。如果你参与了以下任意类型的贡献，都欢迎在 PR 中说明以便归档：

| 贡献类型 | 标识 | 说明 |
|---|---|---|
| 代码实现 | 💻 | 宿主逻辑、客户端渲染、状态机与测试 |
| 文档与说明 | 📖 | README、`docs/state-machine.md`、`NOTICE.md` 等 |
| 问题反馈与排查 | 🐛 | 提交复现步骤明确的 Issue 或定位原因 |
| 翻译与文案 | 🌍 | 对话池文案、日文翻译与提示文本 |
---

## 许可证

代码部分采用 [MIT License](LICENSE)；角色形象、借用音效、字体与衍生素材的权利与限制请参见顶部声明及 [`NOTICE.md`](NOTICE.md)。

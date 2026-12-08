# agy-closure-pet

《明日方舟》可露希尔桌宠 **Antigravity** 移植版（基于 [fengshiyangrouguan/dsh-closure-pet](https://github.com/fengshiyangrouguan/dsh-closure-pet)）。

在 Antigravity 主窗口中渲染可露希尔透明 WebM 桌宠：支持状态动画切换、像素风格气泡、当前模型剩余额度提醒、语音与音效、硬件挂牌以及可编辑台词，且 **零 Agent Token 消耗**（不注册 MCP 工具或 Prompt 规则）。

> [!WARNING]
> **版权与使用边界**：角色形象与音效取自《明日方舟》，衍生素材**仅限个人本机娱乐使用**，对外再分发前请自行确认权利；字体使用 **Ark Pixel**（SIL OFL 1.1）。完整说明见 [`NOTICE.md`](NOTICE.md)。代码部分基于 MIT 协议开源。

---

## 核心功能

- **透明视频状态机**：支持 `idle`、`think`、`sad` 状态及平滑转场，监听 Antigravity 会话运行状态（运行中进入思考动画，正常结束播放 `coin` 提示音，中断触发对应反馈）。
- **当前模型剩余额度**：每 30 秒通过 `GetUserStatus` 获取各模型 `remainingFraction` 与 `resetTime`，自动识别当前窗口选中的模型（也可在扩展面板手动指定），低额度时触发提醒与状态切换。
- **像素气泡与语音**：点击桌宠查看当前模型剩余额度与随机对话，支持 Ark Pixel 像素字体、Ogg 语音与音效。
- **右键设置面板 & 硬件挂牌**：右键桌宠可调整尺寸、气泡缩放、镜像方向、吸附强度、音量及 CPU/内存/GPU 硬件挂牌；扩展面板 **Closure Pet** 支持编辑台词与低额度阈值。

---

## 安装与卸载（Windows PowerShell）

```powershell
# 1. 克隆仓库并安装依赖、构建前端
git clone https://github.com/Lenz2023/agy-closure-pet.git
cd agy-closure-pet
npm install
npm run build:client

# 2. 安装到 Antigravity 插件目录（~/.gemini/config/plugins/agy-closure-pet）
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1

# 卸载（加 --purge-data 可同时清理配置）
powershell -NoProfile -ExecutionPolicy Bypass -File .\uninstall.ps1
```

> **前提**：Antigravity 需带有本地 DevTools 端口启动（存在 `DevToolsActivePort`）。安装后可在扩展面板打开 **Closure Pet** 查看状态或开关桌宠。

---

## 与原版（DSH）的差异

| 功能 | 原版（DeepSeek Harness） | Antigravity 移植版 |
| :--- | :--- | :--- |
| 会话运行 / 结束状态 | 订阅 DSH 事件流 | 轮询 `ListConversations` `runState` |
| 额度 / 计费 | DeepSeek 账户余额、花费、峰谷时段 | 当前使用模型的 `remainingFraction` 剩余百分比与刷新时间 |
| 工具结果 / 报错 / 授权提醒 | 订阅 DSH 内部事件 | Antigravity 未暴露对应接口，未移植 |

设置持久化保存在 `~/.gemini/config/agy-closure-pet/.dshcl.json`。

## 致谢

原项目：[fengshiyangrouguan/dsh-closure-pet](https://github.com/fengshiyangrouguan/dsh-closure-pet)（MIT License）。

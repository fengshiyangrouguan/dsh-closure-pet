# 自定义语音工作台（Windows）

**不需要 AI 生成？无需安装任何东西。** 原有文字气泡、内置中日语音、音量和右键菜单继续可用。新增台词时只有主动点「生成 AI 语音」才会进入工作台。默认是模拟模式，只产生短测试音；需要真实人声时才部署并启用 Conda 引擎。

## 使用流程

1. 在 DSH 的「设置 → 可露希尔桌宠 → 语音工作台 → 引擎设置」确认模式。独立 Electron 副窗只播放正式语音，不能管理素材或任务。
2. 在「参考素材」选择中文或日语，导入本地音频，填入与录音一致的逐字稿，确认有权用于语音生成后导入。可试听或删除。**逐字稿不是要生成的新台词。**
3. 关闭工作台，在对话池新增或编辑台词，点该行「生成 AI 语音」。选择同语言参考素材；中文原文是绑定键，生成日语还要手填日文译文，不会自动翻译。相同中文原文跨场景共享绑定，改中文会产生新键，旧语音可在语音库删除。
4. 任务串行执行。等候时可取消；候选只用于试听，点「确认保存并绑定」才替换对应语言。候选暂存在宿主内存，重启会丢失。不要用模拟测试音覆盖要保留的版本。
5. 在「语音库 → 编辑剪切」拖动两侧边界或滑块，播放选区。若首尾停顿过长，建议点击「去首尾静音」自动调整选区，试听确认后再保存。自动裁剪保留约 60 ms 边缘及句中停顿，全静音不会自动剪切。保存后下次播放生效。「恢复原声」回到**第一次保存**，不是逐步撤销。「删除」同时清除该语言的备份。
6. 右键桌宠 → 声音与语音 → 开启角色语音，选对语言并调高音量。触发对应台词时优先自定义，其次同语言内置，均无则只显示气泡。

### 参考素材与 PRTS

生成时默认仅参考音色（跨语种模式）。只有确认逐字稿与录音语言、内容逐字一致时，才勾选「使用逐字稿（Zero-shot）」。Wiki 中文台词可能是其他语种配音的译文，错配可能导致念错或无法正常收尾。

建议 3–10 秒单人、无背景音乐的清晰录音，语言与目标一致。文件上限 16 MiB、时长 0.1–30 秒。建议 WAV；浏览器可解码的其他格式会转换为 16 kHz 单声道 PCM16 WAV。若解码失败，先在本地导出 WAV。

在「参考素材」点击 **从 PRTS 导入**，宿主才会通过 MediaWiki 只读 API 获取可露希尔的条目和台词。结果在内存缓存 10 分钟，下拉框按实际编号显示（核实时为 38 条，编号不连续）。选择中文和条目会预填中文台词，可编辑校对；当前 Wiki 没有日文逐字稿，选择日语后请手动填写录音中的日文原话，不要把中文翻译当作逐字稿。

点击「打开 PRTS 官方页面」可在新窗口查看[语音记录](https://prts.wiki/w/可露希尔/语音记录)。插件不会请求音频直链。请将有权使用的本地音频拖入虚线区，或点「选择本地音频」。核对语言、录音和逐字稿后，勾选授权并点击「导入并选用」，浏览器自动转码并上传到本地宿主。网络离线、超时或页面结构变化时，仍可直接选择文件并手填文本。没有合适授权时使用自己的录音。不要上传素材、生成结果或模型到代码仓库。

## 独立部署：仅生成真实语音时需要

当前验证目标是 Windows x64、可用的 NVIDIA CUDA 显卡及驱动。需在同一终端能找到 `conda.exe`、Git、Git LFS、`curl.exe` 和 64 位 Windows PowerShell。建议 D 盘预留 30 GiB，安装期间需要联网。当前固定使用 `D:\ClosureVoice\closure-voice-engine`，首次部署请确认该位置未被其他项目使用、不是目录联接。**已经验证就绪的电脑直接跳到联调，不要重装。**

在仓库根目录运行以下 PowerShell；每一步在独立进程内设置缓存路径，不需要激活或更新 base，也不要执行 conda init。

```powershell
Get-Command conda.exe, git.exe, curl.exe -ErrorAction Stop
git lfs version
foreach ($stage in 'environment','source','dependencies','model','verify') {
  powershell.exe -NoProfile -File .\runtime\cosyvoice\install.ps1 -Stage $stage
  if ($LASTEXITCODE -ne 0) { throw "停止于 $stage，请检查报错后重试该阶段" }
}
```

脚本按 prefix 创建 `env`（Python 3.10），在 `src` 固定 CosyVoice v2.0 与 Matcha-TTS，安装锁定依赖，校验 ModelScope `iic/CosyVoice2-0.5B` 非流式所需的 13 个文件及准备 WeText 规则，最后加载模型验证。`cache\verify.ok` 为成功标记。真实模式下全新目录亦可从工作台确认启动安装；进度按阶段计算，暂停后可继续，失败时可重试。已有外部部署目录不会被网页覆盖或卸载。详见[部署记录与版本](custom-voice-conda.md)及[文件校验清单](../runtime/cosyvoice/model-lock.json)。

**数据分离**：用户语音位于 `$DSH_HOME\closure-pet-voice`（未指定时为 `%USERPROFILE%\.dsh\closure-pet-voice`），含 `generated`、`originals`、`references`、`manifest.json`。备份这整个目录。切回旧插件、关闭真实模式或卸载引擎不应删除这些数据；播放已绑定的音频不需要加载模型。

## DSH 本地开发联调

本仓库是插件，不是独立 DSH 服务。以下命令针对已安装 `dsh-closure-pet` 的 desktop profile。在源码仓库根目录执行。若改过前端源码，先执行 `npm run build:client` 和 `npm run build:desktop`。本机已构建则无需重复。

```powershell
# 只读检查，不更改 profile。确认输出的 Profile 和 Target 是预期路径。
powershell.exe -NoProfile -File .\tools\voice-acceptance.ps1 -Action Check
```

检查成功后完全退出 DSH（含托盘），再运行：

```powershell
powershell.exe -NoProfile -File .\tools\voice-acceptance.ps1 -Action Start
```

[脚本](../tools/voice-acceptance.ps1) 检查 pnpm、Conda、插件、验证标记和 DSH 路径；将 `profiles\desktop` 的 `package.json`、`pnpm-lock.yaml` 连同 SHA-256 备份至 `$DSH_HOME\closure-voice-backup`。仅将桌宠依赖指向 `link:<当前仓库绝对路径>`，保留其他依赖及 bundles，执行 `pnpm install --no-frozen-lockfile --ignore-scripts`，校验客户端，然后临时设置 `DSH_CLOSURE_VOICE_ENGINE=conda` 启动宿主。不会设置系统变量。脚本默认程序路径见下；不同位置时在 Check 和 Start 命令末尾加 `-DshExe '实际完整路径'`。需要指定其他用户目录时，三条命令都加同一个 `-DshHome '目录'`。

**已经切换本地链接，仅需再次启动**：请勿再次执行 Start 覆盖备份。完全退出 DSH 后，在新 PowerShell 会话执行：

```powershell
$env:DSH_CLOSURE_VOICE_ENGINE = 'conda'
Start-Process -FilePath 'D:\software\deepseek harness\DeepSeek Harness.exe'
Remove-Item Env:DSH_CLOSURE_VOICE_ENGINE -ErrorAction SilentlyContinue
```

进程已继承启动时的变量。仅想切回模拟模式时，退出后从未设置该变量的终端启动即可。若工作台仍显示模拟模式，请检查是否复用了旧进程、是否加载了本地插件、启动终端是否能找到 `conda.exe`。

### 验收与回滚

- 检查工作台为「CosyVoice2 · Conda / 已就绪」，导入授权录音，新增一句测试台词，试听候选，确认保存前不会改变正式绑定。
- 确认后分别在宿主和副窗触发播放，再执行剪切、恢复、删除，验证另一语言不变。用单独的测试台词，避免覆盖正式语音。
- 验收期间避免修改其他插件依赖。完全退出 DSH 后在同一仓库运行：

```powershell
powershell.exe -NoProfile -File .\tools\voice-acceptance.ps1 -Action Rollback
```

回滚校验并恢复两个原始文件，再运行 `pnpm install --frozen-lockfile --ignore-scripts`。成功后备份目录改名为 `closure-voice-restored-<随机标识>`，从正常快捷方式重开 DSH。回滚仅恢复插件依赖，不撤销台词、录音或引擎；请另行清理测试台词。若 pnpm 失败，保留备份，检查网络、pnpm 版本及锁文件兼容性后重试 Rollback，不要删除 node_modules 或覆盖备份。

## 常见问题

- **6 GiB 显存够吗？** RTX 4050 Laptop 的 CUDA FP16 验证成功，但整卡峰值约 5.85 GiB，含其他程序。关闭游戏和高显存应用；不能保证所有 6 GiB 设备都成功。没有验证自动 CPU 降级。
- **低内存或磁盘告警**：可用内存低于 8 GiB 或空间低于 30 GiB 会提醒，这不是硬件总容量。关闭其他高占用程序，预留安装缓存空间。
- **为什么生成一条要一分钟以上？** 默认每次启动和退出模型，验证机完整请求约 80 秒，纯推理约 16 秒。任务串行，真实模式超时 300 秒，没有后台常驻或短时复用。
- **中文或空格路径**：仓库路径可含中文，PowerShell 路径用引号和 `-LiteralPath`。引擎目录保持固定英文短路径，避免原生依赖兼容性问题。不要把引擎放入用户语音目录。
- **找不到 pnpm**：在准备启动 DSH 的普通 PowerShell 运行 `where.exe pnpm` 和 `pnpm.cmd --version`。若只有开发工具自带的 pnpm，换到能正常运行 pnpm 的终端再执行脚本；不要先手改 profile。

**已有手动备份的例外**：如果此前已将依赖改成当前仓库的 `link:`，并在 desktop profile 留有 `package.before-voice.json`、`pnpm-lock.before-voice.yaml`，不要再次执行 Start。先确认备份确实是自己的原版文件，按上面的「仅需再次启动」命令验收。完全退出后用 `powershell.exe -NoProfile -File .\tools\voice-acceptance.ps1 -Action RollbackBeforeVoice`。该命令会另存当前链接配置，再使用旧备份恢复原 GitHub 版，不会删除原备份；不要与脚本的 Rollback 混用。

# 自定义语音：接口与部署设计

## P0 边界与目录

DSH 的 lib/index.js 取 DSH_HOME，默认 ~/.dsh。lib/store.js 继续管理 .dshcl.json，不向设置写音频。宿主为唯一写者，副窗独立读盘。P0 仅测试通过存储 API 注入 Mock，没有用户写入入口。

- 用户目录 `$DSH_HOME/closure-pet-voice/`：manifest.json、generated/、originals/；后续 references/ 和译文也归用户。首次写入才创建。
- 引擎目录 `<用户选择>/closure-voice-engine/`（规划）：src/、env/、models/、cache/、安装日志和所有权标记。解析真实路径后禁止与用户数据目录相等或互相包含。卸载只处理带标记的受管文件，绝不删除所选父目录或用户语音。
- Electron 用随机回环端口 HTTP 加载页面、音频和配置；helper.json 在 closure-pet-desktop 下。现有 preload 只提供穿透、番茄钟通知和退出，没有文件对话框。未来音频使用 file input；安装目录需独立受限 IPC（仅可信窗口触发目录选择，返回不透明令牌），网页不能直接指定任意主机路径。

## 数据与优先级

保留 settings.dialogues 原有字符串池。未来生成请求 `{textZh:string, textJa?:string, lang:"zh"|"ja", referenceId:string}`。中文原文非空，按原文精确匹配，跨场景同句共享；译文独立按中文键保存。生成日语必须提供非空日文，不用中文冒充翻译。改中文视作新键；改译文提示重生成，不静默覆盖旧音频。

内置 `/dsh-closure/assets/voice/manifest.json` 与自定义公开清单同形：`{"你好":{"zh":"<uuid>.wav","zhMs":1200,"ja":"<uuid>.wav","jaMs":1400}}`。文件相对各自音频根；内置通常为 OGG。私有清单另含 zhOriginal/zhOriginalMs、jaOriginal/jaOriginalMs，不公开。按中文键和语言分别覆盖文件及时长，不跨语言借用；自定义文件缺失、加载或启动播放失败时尝试同语种内置，再失败返回 0，仅气泡。内置成功后缓存；原先单个 Promise 永久缓存，现在每次播放重读自定义索引，也可 await voice.refresh()。duration() 同步返回最近快照，play() 返回实际媒体毫秒数。并发刷新以后发请求为准。

`createVoiceStorage(home)`：put(text,lang,wavBuffer,ms)、get(text)、list(builtin?)、audio(name)、remove(text,lang)、rollback(text,lang)。可信调用者负责音频解码与时长校验。首次 put 保存原声；更新使用新文件名、同目录临时清单 rename 发布，再清理旧文件。回滚恢复首次版本，不是多级撤销。删除同时清理该语言备份。无跨进程写锁，后续写接口仅由宿主串行执行。

## HTTP 合约

以下相对 `/dsh-closure/voice`。现有 lib/routes.js 用 ctx.webServer.register 的 prefix 路由及宿主请求校验，销毁时注销。副窗共享同一个处理器，仅接受本机指定 Host 和同源 Origin（如提供）。响应 no-store。

|方法与路径|结果|阶段|
|---|---|---|
|GET /manifest.json|自定义公开索引，空库为 `{}`|P0|
|GET /audio/:name|仅索引内当前文件，audio/wav；无匹配 404，非 GET 405|P0|
|GET /engine|状态、阶段、进度、错误和可重试标志|规划|
|POST /engine/install、/engine/retry、/engine/cancel；DELETE /engine|安装需目录令牌、设备选择和同意；返回任务 ID|规划|
|POST /references|multipart 音频、逐字稿、语言、使用授权确认，返回 referenceId|规划|
|POST /jobs；GET /jobs/:id；DELETE /jobs/:id|双语生成请求；查询进度与候选音频；取消|规划|
|PUT /clips；DELETE /clips；POST /clips/rollback|中文键和语言；保存时附 WAV 或候选 ID，返回新索引|规划|

写操作需本机授权、同源校验、大小/时长限制、版本冲突返回 409；不接受任意命令、路径或下载 URL。候选试听后再替换，成功立即刷新。

## 编辑器（规划）

Web Audio decodeAudioData 解码，按像素统计峰谷绘波形；选区按采样帧对齐，AudioBufferSourceNode.start(0, offset, duration) 试听。短窗 RMS 检测首尾静音，保留边缘余量，不剪句中停顿；全静音禁用自动裁剪。前端编码 PCM16 WAV 后保存，后端复核格式，不要求 FFmpeg。

## 安装器（规划，未在 Windows 实装）

`absent → preflight → source → environment → dependencies → model → verify → ready → uninstalling → absent`。预检路径、可写性、磁盘、设备；阶段完成持久化版本、校验值与进度。失败进入 failed，取消进入 paused，停止子进程并释放锁。重试重验检查点，从首个不完整阶段恢复；仅资源标识一致且服务端支持 Range 时续传 .part，否则重下该文件。清理损坏分片和本次临时目录，保留已验证缓存与旧可用版本；通过导入、设备和短句推理验证再切换。卸载失败保留清单供重试。

## 外部核实（2026-12-26）

[官方仓库](https://github.com/QwenAudio/CosyVoice) 当前推荐 Fun-CosyVoice3-0.5B-2512；[Releases](https://github.com/QwenAudio/CosyVoice/releases) 无稳定发布。git ls-remote 见 flow_cache 与 v2.0。为固定接口，首版选 v2.0（8555549e882236e6541748b1042d95693caa82ba，含递归子模块），ModelScope `iic/CosyVoice2-0.5B`，部署前还要锁定模型 revision。不是把主线模型套在旧代码上。

[固定版源码](https://github.com/QwenAudio/CosyVoice/blob/8555549e882236e6541748b1042d95693caa82ba/cosyvoice/cli/cosyvoice.py)：

```python
def inference_zero_shot(self, tts_text, prompt_text, prompt_speech_16k, zero_shot_spk_id='', stream=False, speed=1.0, text_frontend=True):
    ...
```

第三参是 16 kHz 参考音频张量，不是路径；参考逐字稿与合成目标分离。迭代取 tts_speech，按模型 sample_rate 输出。

Windows x64 独立 Conda Python 3.10（上游示例，非声明的最低版本）；[依赖](https://github.com/QwenAudio/CosyVoice/blob/v2.0/requirements.txt) torch/torchaudio 同为 2.3.1，匹配 CPU 或 CUDA 构建；Windows onnxruntime 1.18.0，不安装 Linux 专用推理组件。先验证 CPU，再测 CUDA。使用 wetext 0.0.4，不装 Linux ttsfrd wheel；pynini 非此固定版直接依赖，不照搬旧教程编译 OpenFst。load_wav 指定 soundfile，先验证 WAV 解码与重采样；上游 SoX 指令针对 Linux，Windows 不直接套用。仅额外格式转码需要时探测 FFmpeg 可执行文件与 DLL，不把它当作基础播放前提。

[PRTS 角色页](https://prts.wiki/w/可露希尔) 指向[语音记录](https://prts.wiki/w/可露希尔/语音记录)，可见中文台词。公开页面说明可播放、下载各语言并查看原文；本机直接请求返回 403，无法据此断言登录要求、具体防护、媒体格式或日文逐句映射。未下载音频。自动导入暂不启用；后续只按允许的公开接口，以条目 ID + 语言绑定音频和逐字稿，核对 MIME 与实际解码，不按数组顺序猜测。遇拒绝停止，不规避限制。保底为用户导入有权使用的本地参考音频和对应语言逐字稿，人工试听确认。

## P1-A / P1-B：Mock 联调补充（优先于上面的规划）

- 管理 JSON 请求发给 DSH 宿主，写入需本机 Host、对应 Origin 和同源 Fetch Metadata（如有）；仅副窗只读播放接口不参与管理。Electron 主窗口调用 `__petDesktop.selectVoiceDirectory()` 返回一次性 ticket，2 分钟有效，后一次选择覆盖前一次。由调用者把 ticket 交给宿主安装接口；本轮无跨窗 UI。POST engine/install JSON `{ticket,consent:true,mock:true}`；状态用 GET engine 轮询，不接收路径。取消异步生效；failed/paused 可 retry，卸载失败重发 DELETE。状态文件 `$DSH_HOME/.voice-engine.json`，引擎子目录只接受新建，卸载仅移除登记的标记文件，遇未知内容停止。
- `runner(stage,{root,signal,partial})` 为受信的可注入步骤；必须响应 abort 并释放资源。阶段顺序见上，preflight 每次重跑，其他阶段检查标记再跳过。partial 是本次暂存，非下载缓存。仅阶段级恢复；真实文件校验、字节续传、依赖安装和子进程终止留给 P1-C。预检 30 GiB 磁盘和 8 GiB 空闲内存仅是工程预警值。
- POST references 用 multipart：audio、lang、transcript、consent=true；GET references；GET references/:id/audio；DELETE references JSON `{id}`。JSON `{source:"prts"}` 返回 422 PRTS_MANUAL_IMPORT_REQUIRED。上传仅接受标准 44 字节头单声道 PCM16 WAV，8–48 kHz、10 ms–120 秒、最大 8 MiB，其他请求体/额外开销上限 16 KiB。
- POST jobs 在 ready 后使用上述双语字段并加 `mock:true`。adapter 接收任务、reference、audio、signal、progress，返回 WAV Buffer。默认生成 500 ms 测试音，非人声。GET jobs/:id、GET jobs/:id/audio、DELETE jobs/:id。串行队列最多 16 条，超时默认 60 秒；取消后等待协作清理，100 ms 后放弃无响应结果。真实适配器必须主动终止计算。候选只驻留进程内存，后续入队清理超过 15 分钟的非活动任务，重启丢弃。
- PUT clips JSON `{jobId}` 确认候选；或 multipart `{textZh,lang,audio,previous}` 保存编辑结果。DELETE clips、POST clips/rollback 使用 JSON `{textZh,lang,previous}`。previous 为当前该语言文件名，首次创建省略；冲突 409。保存后调用 `voice.refresh()`。错误体 `{error:代码}`，宿主层拦截除外。

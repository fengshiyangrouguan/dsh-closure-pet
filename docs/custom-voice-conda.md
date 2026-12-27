# P1-C：Windows Conda 部署与验证记录

这是固定 prefix 的本地验证方案，非通用安装 UI。DSH 默认仍用 Mock。若要让宿主连接已部署环境，仅在启动该宿主的进程中设置 `DSH_CLOSURE_VOICE_ENGINE=conda`。GET engine 应返回 `external:true`、`mock:false`、`state:ready`。POST jobs 显式传 `mock:false`，审批候选和绑定仍走原接口。已部署的外部环境不允许通过网页安装或卸载。默认 GPU FP16，串行、单请求单进程，真实任务超时 300 秒。

## 安装合约

- Windows x64，已有 Conda、Git LFS、curl.exe、64 位 PowerShell、支持 CUDA 的 NVIDIA 显卡。使用 `D:\ClosureVoice\closure-voice-engine` 专用目录；不要将已有项目或语音数据放在此路径。安装前核对目标不含目录联接。脚本仅应在独立子进程运行，缓存变量不写系统配置。
- 在项目根目录逐阶段调用 `powershell.exe -NoProfile -File .\runtime\cosyvoice\install.ps1 -Stage <阶段名>`。顺序 `environment → source → dependencies → model → verify`。创建 prefix 属于引导步骤；之后由 `conda run --no-capture-output -p <prefix>` 执行。`cache/*.ok` 是单阶段成功记录，不代表运行时完整性证明。重新部署前先重验版本与哈希。
- `requirements.txt` 来自实际环境的 `pip list --format=freeze`（不含 pip 本身）。PyTorch 与 torchaudio 从 cu121 轮子源先装，Whisper 等使用已有构建工具，不使用系统 Python。实际部署时针对慢速下载使用校验后的本地 wheel 缓存，未重新创建第二个干净环境测试一键全量安装。
- `download.py` 固定 ModelScope iic/CosyVoice2-0.5B 的 6e3aa301f53582fa2de88625f89a29cb80d0fba1，`model-lock.json` 只包含非流式用的 13 个文件，逐个核验 SHA-256 和长度。WeText 使用 Git LFS 的 pengzhendong/wetext 887eec2274a4502b9252185d0e6ee4614687c475，显式传入中英文 TN 文件，避免自动同步所有语言。主代码 v2.0 8555549e882236e6541748b1042d95693caa82ba，Matcha-TTS dd9105b34bf2be2230f4aa1e4769fb586a3c824e。
- 进程树由 Windows Job Object 托管。若绑定失败则不启动 Conda。取消时杀掉 supervisor，关闭最后一个 job 句柄，队列等待退出再处理下一条。`probe.py` 是显式测试入口，非普通推理路径。

## 2026-12-26 实测

Conda 24.9.2，Python 3.10.22，RTX 4050 Laptop 6141 MiB，torch/torchaudio 2.3.1+cu121。ONNX Runtime 1.18.0 CPU 分词，主要神经网络 CUDA FP16。Windows 本地 Zira 合成英文参考，目标中文；仅链路验证，待替换为有权使用的真实参考音频试听。没有测试日文听感或 CPU 整模型性能。

|测试|加载秒|推理秒|结果|
|---|---:|---:|---|
|独立加载|31.00|—|24000 Hz|
|单句|30.85|18.24|3.36 秒|
|串行 1|29.49|16.04|3.00 秒，含启动 79.67 秒|
|串行 2|30.53|15.56|3.00 秒，含启动 82.29 秒|

单句 Python 进程内总耗时 71.46 秒，不含外部 Conda 启动。单句 PyTorch 峰值分配 2023936512 字节、保留 2610954240 字节；NVML 100 ms 采样整卡从 3681374208 到最高 6278209536 字节，包含系统和其他进程。独立加载的进程工作集峰值 5834817536 字节，单句 5765402624 字节。取消与超时使用同一 supervisor 启动持有 CUDA 张量的 Python 进程及其子进程，分别发送取消和超时信号，检查两个 PID 均退出，不是中断实际合成的性能测试。

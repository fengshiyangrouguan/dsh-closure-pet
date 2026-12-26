import { controls, request } from './api.js'
const stages = {
  absent: '未安装',
  preflight: '环境预检',
  source: '获取源码',
  environment: '准备 Conda 环境',
  dependencies: '安装依赖',
  model: '下载模型',
  verify: '验证模型',
  ready: '已就绪',
  paused: '已暂停',
  failed: '安装失败',
  uninstalling: '卸载中',
}
const warnings = {
  LOW_MEMORY: '可用内存不足 8 GiB，建议关闭高占用程序。',
  LOW_DISK: '建议预留 30 GiB 空间。',
  NON_ASCII_PATH: '路径含中文或非 ASCII 字符。',
  SPACES_IN_PATH: '路径含空格。',
  NVIDIA_UNAVAILABLE: '未检测到 NVIDIA 设备或驱动。',
}
export const installing = (state) =>
  ['preflight', 'source', 'environment', 'dependencies', 'model', 'verify', 'uninstalling'].includes(state)
export function warningText(env) {
  const lines = (env?.warnings || []).map((code) => warnings[code] || code)
  if (env?.gpu?.some((g) => Number(g.match(/(\d+)\s*MiB/)?.[1]) <= 6144))
    lines.push('显存约 6 GiB 或更少，生成时建议关闭其他 GPU 应用。')
  return lines
}
export function makeInstaller(React) {
  const { createElement: h } = React
  const { button, row } = controls(React)
  const gib = (n) => (n / 1024 ** 3).toFixed(1) + ' GiB'
  return function Installer({ engine, setEngine, run, busy, reload }) {
    const { state, mock, environment: env, progress, error } = engine
    const picker = window.__dshClosurePet?.selectVoiceDirectory
    function action(name) {
      return run(async () => {
        let data
        if (name === 'install') {
          if (
            !confirm(
              mock
                ? '创建模拟引擎？不会下载模型，生成结果仅为测试音。'
                : '即将在 D:\\ClosureVoice 创建独立 Conda 环境并下载模型。建议预留 30 GiB，确认继续？',
            )
          )
            return
          const ticket = mock && picker ? await picker() : undefined
          if (mock && picker && !ticket) return
          data = { ticket, consent: true, mock, useDefault: !ticket }
        }
        setEngine(await request('engine/' + name, 'POST', data))
      })
    }
    return h(
      'section',
      null,
      row(
        h('strong', null, mock ? '模拟引擎 · 仅测试音' : 'CosyVoice2 · Conda'),
        stages[state] || '检测中',
        button('刷新状态', () => run(reload), busy),
      ),
      h('progress', { value: state === 'ready' ? 100 : progress || 0, max: 100 }),
      env &&
        h(
          'article',
          null,
          `${env.platform} / ${env.arch} · ${env.cpu}`,
          h('p', null, `可用内存 ${gib(env.availableMemory)} · 磁盘剩余 ${gib(env.freeBytes)}`),
          ...(env.gpu || []).map((g) => h('p', { key: g }, g)),
          ...warningText(env).map((w) => h('p', { key: w, className: 'cv-warn' }, w)),
        ),
      error && h('p', { className: 'cv-warn' }, error),
      h(
        'p',
        null,
        mock
          ? picker
            ? '安装时将请求目录授权。'
            : '宿主未提供目录选择器，模拟安装使用 DSH 用户目录，不下载模型。'
          : '固定位置 D:\\ClosureVoice · 每次生成后释放显存。',
      ),
      row(
        state === 'absent' && button('开始安装', () => action('install'), busy, 'primary'),
        installing(state) && state !== 'uninstalling' && button('暂停 / 取消', () => action('cancel'), busy),
        ['paused', 'failed'].includes(state) &&
          button(state === 'paused' ? '继续安装' : '重试', () => action('retry'), busy),
        mock &&
          ['paused', 'failed', 'ready'].includes(state) &&
          button(
            '卸载模拟引擎',
            () =>
              run(async () => {
                if (confirm('仅清理模拟引擎，保留正式语音？')) setEngine(await request('engine', 'DELETE'))
              }),
            busy,
          ),
      ),
    )
  }
}

/**
 * 配色方案：决定海报上文字、角标、卡片用什么颜色。
 * 内置背景用 PRESETS 里对应的一项；AI 背景一律是深色图，统一用 aiTheme()。
 */
export interface Theme {
  id: string
  name: string
  /** 主文字 */
  text: string
  /** 次要文字 */
  subText: string
  /** 强调色：角标、序号、时钟 */
  accent: string
  /** 强调色上面的文字 */
  onAccent: string
  /** 时间卡片的填充与描边 */
  card: string
  cardBorder: string
  /** 内容为空时的提示文字 */
  hint: string
  /** 占位的序号圆圈描边 */
  ghostStroke: string
  /** 内置渐变背景的起止颜色和光晕 */
  gradient: { from: string; to: string }
  glow: string
  /** 浅色方案下，装饰线条要用深色 */
  decoration: string
}

const DARK = {
  text: '#ffffff',
  subText: 'rgba(255,255,255,0.80)',
  card: 'rgba(255,255,255,0.10)',
  cardBorder: 'rgba(255,255,255,0.18)',
  hint: 'rgba(255,255,255,0.38)',
  ghostStroke: 'rgba(255,255,255,0.50)',
}

export const PRESETS: Theme[] = [
  {
    id: 'biz-blue',
    name: '商务蓝',
    ...DARK,
    accent: '#FFB020',
    onAccent: '#3a2400',
    gradient: { from: '#071f3d', to: '#1260c4' },
    glow: '#3b82f6',
    decoration: 'rgba(255,255,255,0.12)',
  },
  {
    id: 'tech-purple',
    name: '科技紫',
    ...DARK,
    accent: '#22D3EE',
    onAccent: '#00323a',
    gradient: { from: '#150a33', to: '#5b21b6' },
    glow: '#a855f7',
    decoration: 'rgba(255,255,255,0.12)',
  },
  {
    id: 'warm-orange',
    name: '活力橙',
    ...DARK,
    accent: '#FFE066',
    onAccent: '#4a3200',
    gradient: { from: '#4a1505', to: '#e8590c' },
    glow: '#fb923c',
    decoration: 'rgba(255,255,255,0.14)',
  },
  {
    id: 'festive-red',
    name: '喜庆红',
    ...DARK,
    accent: '#FFD166',
    onAccent: '#4a3200',
    gradient: { from: '#5c0a0a', to: '#c81e1e' },
    glow: '#f59e0b',
    decoration: 'rgba(255,255,255,0.14)',
  },
  {
    id: 'light',
    name: '简约浅色',
    text: '#14213d',
    subText: 'rgba(20,33,61,0.68)',
    card: 'rgba(255,255,255,0.82)',
    cardBorder: 'rgba(20,33,61,0.08)',
    hint: 'rgba(20,33,61,0.32)',
    ghostStroke: 'rgba(20,33,61,0.35)',
    // 默认主题，跟随页面的新拟物风格：近白底、紫罗兰强调
    accent: '#6d5dfc',
    onAccent: '#ffffff',
    gradient: { from: '#f7f8fa', to: '#e2e7ee' },
    glow: '#d8d3ff',
    decoration: 'rgba(20,33,61,0.08)',
  },
]

/**
 * 选中 AI 背景时的配色。AI 背景一律是深色图，所以文字、提示色固定取深色背景专用的一套，
 * 不跟随上一次选中的预设方案（否则从“简约浅色”切过来会变成深色底配深色字）。
 */
export function aiTheme(accent: string): Theme {
  const base = PRESETS.find((theme) => theme.id === 'biz-blue') ?? PRESETS[0]!
  return {
    ...base,
    id: 'ai',
    name: 'AI 背景',
    accent: accent || base.accent,
    onAccent: '#1f1300',
    // AI 背景画面复杂，时间卡片压暗一些保证可读
    card: 'rgba(8,16,30,0.50)',
    cardBorder: 'rgba(255,255,255,0.20)',
  }
}

/** 内置背景的 CSS 渐变，用来画面板里的小色块 */
export function cssGradient(theme: Theme, angle = 135): string {
  return `linear-gradient(${angle}deg, ${theme.gradient.from}, ${theme.gradient.to})`
}

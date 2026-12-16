import { Alert, Button, Spin } from 'antd'
import { cssGradient, PRESETS } from '../themes'
import type { BackgroundStyle, PosterState } from '../types'
import { Section } from './ui'

interface Props {
  state: PosterState
  styles: BackgroundStyle[] | null
  aiEnabled: boolean
  /** 正在生成的 AI 背景风格 */
  generating: string | null
  onPickPreset: (id: string) => void
  onPickAi: (style: BackgroundStyle) => void
  onShuffle: (styleId: string) => void
}

export function BackgroundPanel({
  state,
  styles,
  aiEnabled,
  generating,
  onPickPreset,
  onPickAi,
  onShuffle,
}: Props) {
  const usingAi = Boolean(state.aiBackground)

  return (
    <div className="panel">
      <Section title="纯色与渐变" hint="立即可用，不依赖网络">
        <div className="swatches">
          {PRESETS.map((theme) => {
            const active = !usingAi && state.themeId === theme.id
            return (
              <button
                key={theme.id}
                type="button"
                className={`swatch swatch-frame${active ? ' is-active' : ''}`}
                onClick={() => onPickPreset(theme.id)}
              >
                <span className="swatch-color" style={{ background: cssGradient(theme) }} />
                <span className="swatch-name">{theme.name}</span>
              </button>
            )
          })}
        </div>
      </Section>

      <Section title="AI 背景" hint="按风格生成，生成过的会保留复用">
        {!aiEnabled && (
          <Alert
            className="uploader-status"
            type="warning"
            showIcon
            title="AI 背景暂不可用：请先启动后端并配置 API Key"
          />
        )}
        <div className="swatches">
          {(styles ?? []).map((style) => {
            const active = state.aiBackground?.styleId === style.id
            const busy = generating === style.id
            return (
              <div key={style.id} className={`swatch${active ? ' is-active' : ''}`}>
                <button
                  type="button"
                  className="swatch-button swatch-frame"
                  disabled={!aiEnabled || (generating !== null && !busy)}
                  onClick={() => onPickAi(style)}
                >
                  {style.latestUrl ? (
                    <img className="swatch-color" src={style.latestUrl} alt="" />
                  ) : (
                    <span
                      className="swatch-color"
                      style={{
                        background: `radial-gradient(circle at 70% 22%, ${style.accent}66, #0b1a33 72%)`,
                      }}
                    />
                  )}
                  {busy && (
                    <span className="swatch-busy">
                      <Spin size="small" />
                      生成中，约 10 秒
                    </span>
                  )}
                  <span className="swatch-name">{style.name}</span>
                </button>
                {active && (
                  <Button
                    className="swatch-action"
                    size="small"
                    disabled={generating !== null}
                    onClick={() => onShuffle(style.id)}
                  >
                    换一张
                  </Button>
                )}
              </div>
            )
          })}
        </div>
        {aiEnabled && styles && styles.every((style) => style.count === 0) && (
          <div className="inline-note muted">点一个风格即可生成；同一风格只生成一次，之后直接复用。</div>
        )}
      </Section>
    </div>
  )
}

import {
  AimOutlined,
  DownloadOutlined,
  UndoOutlined,
  ZoomInOutlined,
  ZoomOutOutlined,
} from '@ant-design/icons'
import { App as AntdApp, Button, Space, Tooltip } from 'antd'
import dayjs from 'dayjs'
import { useEffect, useRef, useState } from 'react'
import { PosterRenderer } from '../poster/PosterRenderer'
import { POSTER_HEIGHT, POSTER_WIDTH, safeFileName } from '../poster/template'
import type { Theme } from '../themes'
import type { PosterState, Transform } from '../types'

const MIN_ZOOM = 0.1
const MAX_ZOOM = 1.5
const ZOOM_STEP = 1.2

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

interface Props {
  state: PosterState
  theme: Theme
  onTransformChange: (slot: 'logo' | 'photo', transform: Transform | null) => void
}

export function PosterCanvas({ state, theme, onTransformChange }: Props) {
  const hostRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rendererRef = useRef<PosterRenderer | null>(null)
  /** 适应窗口时的缩放比例 */
  const [fitZoom, setFitZoom] = useState(0.3)
  /** 用户手动缩放后的比例；为 null 表示跟随“适应窗口” */
  const [manualZoom, setManualZoom] = useState<number | null>(null)
  const [exporting, setExporting] = useState(false)
  const { message } = AntdApp.useApp()

  // 回调放进 ref：渲染器只创建一次，不会拿到过期的闭包
  const onTransformChangeRef = useRef(onTransformChange)
  useEffect(() => {
    onTransformChangeRef.current = onTransformChange
  }, [onTransformChange])

  const initial = useRef({ state, theme })

  useEffect(() => {
    const element = canvasRef.current
    if (!element) return
    const renderer = new PosterRenderer(element, initial.current.state, initial.current.theme, {
      onTransformChange: (slot, transform) => onTransformChangeRef.current(slot, transform),
    })
    rendererRef.current = renderer
    return () => {
      renderer.dispose()
      rendererRef.current = null
    }
  }, [])

  useEffect(() => {
    rendererRef.current?.update(state, theme)
  }, [state, theme])

  // 根据可用空间计算适应窗口的比例
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const measure = () => {
      // 纵向要留出舞台的 padding-top 92 + padding-bottom 48，再给悬浮工具条和规格铭牌让位
      const horizontal = 32
      const vertical = 140
      const toolbar = 48
      setFitZoom(
        clamp(
          Math.min(
            (host.clientWidth - horizontal) / POSTER_WIDTH,
            (host.clientHeight - vertical - toolbar) / POSTER_HEIGHT,
          ),
          MIN_ZOOM,
          MAX_ZOOM,
        ),
      )
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(host)
    return () => observer.disconnect()
  }, [])

  const zoom = manualZoom ?? fitZoom
  useEffect(() => {
    rendererRef.current?.setZoom(zoom)
  }, [zoom])

  const moved = Boolean(state.logo?.transform) || Boolean(state.photo?.transform)

  async function exportPng() {
    const renderer = rendererRef.current
    if (!renderer) return
    setExporting(true)
    const close = message.loading('正在导出 PNG…', 0)
    try {
      const blob = await renderer.exportPng()
      const name = state.copy.headline.trim() || state.info.courseTitle.trim() || '直播预告'
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${safeFileName(name).slice(0, 20) || '直播预告'}_${dayjs().format('YYYYMMDD-HHmm')}.png`
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch (error) {
      message.error(error instanceof Error ? error.message : '导出失败')
    } finally {
      close()
      setExporting(false)
    }
  }

  function changeZoom(next: number) {
    setManualZoom(clamp(next, MIN_ZOOM, MAX_ZOOM))
  }

  // 装裱垫板要足够厚才能读出“凸起的板”；角标跟随缩放保持比例
  const mountPad = Math.round(18 + 18 * zoom)
  const markLen = Math.max(8, Math.round(14 * zoom))
  const markGap = markLen + Math.max(4, Math.round(4 * zoom))

  return (
    <div className="stage" ref={hostRef}>
      <div
        className="stage-poster"
        style={{
          width: POSTER_WIDTH * zoom + mountPad * 2,
          height: POSTER_HEIGHT * zoom + mountPad * 2,
          padding: mountPad,
        }}
      >
        <div
          className="stage-artwork"
          style={{ '--mark-len': `${markLen}px`, '--mark-gap': `${markGap}px` } as React.CSSProperties}
        >
          <canvas ref={canvasRef} />
        </div>
        <p className="stage-spec">
          {POSTER_WIDTH} × {POSTER_HEIGHT} · PNG
        </p>
      </div>

      <div className="stage-toolbar">
        <Space.Compact>
          <Tooltip title="缩小">
            <Button
              aria-label="缩小"
              icon={<ZoomOutOutlined />}
              disabled={zoom <= MIN_ZOOM}
              onClick={() => changeZoom(zoom / ZOOM_STEP)}
            />
          </Tooltip>
          <Tooltip title="恢复适应窗口">
            <Button className="stage-zoom" onClick={() => setManualZoom(null)}>
              {Math.round(zoom * 100)}%
            </Button>
          </Tooltip>
          <Tooltip title="放大">
            <Button
              aria-label="放大"
              icon={<ZoomInOutlined />}
              disabled={zoom >= MAX_ZOOM}
              onClick={() => changeZoom(zoom * ZOOM_STEP)}
            />
          </Tooltip>
        </Space.Compact>
        <Button icon={<AimOutlined />} onClick={() => setManualZoom(null)}>
          适应窗口
        </Button>
        <Tooltip title={moved ? '让 Logo 和照片回到模板默认位置' : ''}>
          <Button
            icon={<UndoOutlined />}
            disabled={!moved}
            onClick={() => {
              onTransformChange('logo', null)
              onTransformChange('photo', null)
            }}
          >
            恢复默认位置
          </Button>
        </Tooltip>
        <Button
          type="primary"
          icon={<DownloadOutlined />}
          loading={exporting}
          onClick={() => void exportPng()}
        >
          下载 PNG
        </Button>
      </div>

      <p className="stage-tip">拖动 Logo 和照片可调整位置，拖动四角缩放，双击恢复默认位置</p>
    </div>
  )
}

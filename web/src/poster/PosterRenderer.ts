/**
 * 海报渲染器：把 PosterState 画到 Fabric 画布上。
 *
 * 分三层管理对象：
 * - 背景：一张铺满海报的图片，只在配色或背景来源变化时重新加载；
 * - 图片：Logo、讲师照片、二维码，各自常驻，用户可以拖动和缩放 Logo 与照片；
 * - 文字层：标题、时间、亮点、署名等，每次内容变化都整体重建。
 *
 * 预览和导出用的是同一个画布，所以所见即所得。
 */
import { Canvas, Circle, FabricImage, FabricObject, FabricText, Rect, Shadow, Textbox } from 'fabric'
import dayjs from 'dayjs'
import type { Theme } from '../themes'
import type { PosterState, Transform } from '../types'
import { composeAiBackground, renderPresetBackground } from './background'
import { LAYOUT as L, POSTER_HEIGHT as H, POSTER_WIDTH as W } from './template'

type ImageSlot = 'logo' | 'photo' | 'qr'
type MovableSlot = 'logo' | 'photo'

const FONT = '"Noto Sans SC Variable", "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif'
const FONT_FAMILY = '"Noto Sans SC Variable"'

/** Fabric 7 起对象原点默认在中心；这里统一按左上角定位，模板坐标才和对象坐标一致 */
const TOP_LEFT = { originX: 'left', originY: 'top' } as const

/** 含中日韩文字时按字符断行。否则整句中文会被当成一个不可拆分的“词”，文本框只会被撑宽而不会换行 */
const wrapByGrapheme = (text: string) => /[\u3000-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(text)

/** 可拖动图片被选中时的控制点样式，深色和浅色背景上都要看得清 */
const HANDLES = {
  cornerColor: '#ffffff',
  cornerStrokeColor: '#0f172a',
  cornerSize: 16,
  cornerStyle: 'circle',
  transparentCorners: false,
  borderColor: '#60a5fa',
  borderScaleFactor: 2.5,
  padding: 4,
} as const

interface ParagraphOptions {
  left: number
  top: number
  width: number
  fontSize: number
  weight?: number
  lineHeight?: number
  color: string
}

interface LineOptions {
  left: number
  top: number
  fontSize: number
  weight?: number
  color: string
  originX?: 'left' | 'center'
  originY?: 'top' | 'center'
}

interface RectOptions {
  left: number
  top: number
  width: number
  height: number
  radius: number
  fill: string
  stroke?: string
  strokeWidth?: number
  dash?: number[]
  shadow?: Shadow
}

export interface RendererCallbacks {
  /** 用户拖动、缩放了图片，或双击让它回到默认位置（此时 transform 为 null） */
  onTransformChange?: (slot: MovableSlot, transform: Transform | null) => void
}

export class PosterRenderer {
  private readonly canvas: Canvas
  private state: PosterState
  private theme: Theme
  private readonly callbacks: RendererCallbacks

  private background: FabricImage | null = null
  private backgroundKey = ''
  private images: Partial<Record<ImageSlot, FabricImage>> = {}
  private imageSrc: Partial<Record<ImageSlot, string>> = {}
  /** 默认适配时的缩放比例，用来限制缩放范围 */
  private imageBase: Partial<Record<ImageSlot, number>> = {}
  /** 每个图片位一个递增令牌，保证快速连续替换时只有最后一次生效 */
  private tokens: Partial<Record<string, number>> = {}
  private pending = new Set<Promise<unknown>>()

  private layer: FabricObject[] = []
  private helpers = new WeakSet<object>()
  private chip: Rect | null = null
  private qrCard: Rect | null = null
  private disposed = false

  constructor(
    element: HTMLCanvasElement,
    state: PosterState,
    theme: Theme,
    callbacks: RendererCallbacks = {},
  ) {
    this.state = state
    this.theme = theme
    this.callbacks = callbacks

    this.canvas = new Canvas(element, {
      width: W,
      height: H,
      selection: false,
      preserveObjectStacking: true,
      stopContextMenu: true,
      uniformScaling: true,
      hoverCursor: 'grab',
      moveCursor: 'grabbing',
      containerClass: 'poster-canvas',
    })
    this.canvas.on('object:moving', this.handleTransformEvent)
    this.canvas.on('object:scaling', this.handleTransformEvent)
    this.canvas.on('object:modified', this.handleModified)
    this.canvas.on('mouse:dblclick', this.handleDoubleClick)
    // 字体是按需分片加载的：加载完成后重新排版，否则会沿用回退字体的度量
    document.fonts.addEventListener('loadingdone', this.handleFontsLoaded)

    this.render()
  }

  update(state: PosterState, theme: Theme): void {
    if (state === this.state && theme === this.theme) return
    this.state = state
    this.theme = theme
    this.render()
  }

  /** 缩放显示比例；坐标和导出都不受影响 */
  setZoom(zoom: number): void {
    this.canvas.setDimensions({ width: Math.round(W * zoom), height: Math.round(H * zoom) })
    this.canvas.setZoom(zoom)
    this.canvas.calcOffset()
    this.canvas.requestRenderAll()
  }

  /** 等背景和图片都加载完 */
  async idle(): Promise<void> {
    while (this.pending.size > 0) {
      await Promise.allSettled([...this.pending])
    }
  }

  /** 按海报原始分辨率导出 PNG；占位提示和溢出警告不会出现在成图里 */
  async exportPng(): Promise<Blob> {
    await this.idle()
    await Promise.race([
      document.fonts.ready,
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ])

    // 画布是按显示比例缩小的，这里乘回 1/zoom 得到海报原始尺寸的位图。
    // 不要再传 width/height：那两个参数是裁剪范围，会被再乘一次倍率。
    const zoom = this.canvas.getZoom() || 1
    const element = this.canvas.toCanvasElement(1 / zoom, {
      filter: (object) => !this.helpers.has(object),
    })
    // 最后统一画到严格 1080 × 1920 的画布上，消除取整带来的 1 像素误差
    const output = document.createElement('canvas')
    output.width = W
    output.height = H
    const ctx = output.getContext('2d')
    if (!ctx) throw new Error('导出失败：浏览器不支持 Canvas')
    ctx.drawImage(element, 0, 0, W, H)
    return new Promise((resolve, reject) => {
      output.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('导出失败'))),
        'image/png',
      )
    })
  }

  dispose(): void {
    this.disposed = true
    document.fonts.removeEventListener('loadingdone', this.handleFontsLoaded)
    void this.canvas.dispose()
  }

  // ---------- 每次状态变化 ----------

  private render(): void {
    const { state } = this
    this.syncBackground()
    this.syncImage('logo', state.logo?.src ?? null)
    this.syncImage('qr', state.qr?.src ?? null)
    const shown = state.photo && (!state.photo.useCutout || !state.photo.cutout)
      ? state.photo.original
      : state.photo?.cutout ?? state.photo?.original ?? null
    this.syncImage('photo', shown?.src ?? null)
    this.buildLayer()
  }

  private syncBackground(): void {
    const ai = this.state.aiBackground
    const key = ai ? `ai:${ai.src}` : `preset:${this.theme.id}`
    if (key === this.backgroundKey) return
    this.backgroundKey = key

    const token = this.nextToken('background')
    this.track(
      (async () => {
        try {
          const src = ai ? await composeAiBackground(ai.src) : renderPresetBackground(this.theme)
          const image = await FabricImage.fromURL(src)
          if (this.disposed || this.tokens.background !== token) return
          image.set({
            ...TOP_LEFT,
            left: 0,
            top: 0,
            scaleX: W / (image.width || W),
            scaleY: H / (image.height || H),
            selectable: false,
            evented: false,
          })
          if (this.background) this.canvas.remove(this.background)
          this.background = image
          this.canvas.add(image)
          this.canvas.sendObjectToBack(image)
          this.canvas.requestRenderAll()
        } catch (error) {
          console.warn('背景加载失败', error)
        }
      })(),
    )
  }

  private syncImage(slot: ImageSlot, src: string | null): void {
    const current = this.images[slot]
    if (!src) {
      if (current) {
        this.canvas.remove(current)
        delete this.images[slot]
        delete this.imageSrc[slot]
      }
      return
    }
    if (current && this.imageSrc[slot] === src) {
      this.placeImage(slot)
      return
    }

    const token = this.nextToken(slot)
    this.track(
      (async () => {
        try {
          const image = await FabricImage.fromURL(src, { crossOrigin: 'anonymous' })
          if (this.disposed || this.tokens[slot] !== token) return
          this.installImage(slot, src, image)
        } catch (error) {
          console.warn(`${slot} 加载失败`, error)
        }
      })(),
    )
  }

  private installImage(slot: ImageSlot, src: string, image: FabricImage): void {
    const movable = slot !== 'qr'
    image.set({
      ...TOP_LEFT,
      selectable: movable,
      evented: movable,
      hasControls: movable,
      hasBorders: movable,
      hoverCursor: movable ? 'grab' : 'default',
      moveCursor: 'grabbing',
      lockRotation: true,
      lockSkewingX: true,
      lockSkewingY: true,
      lockScalingFlip: true,
      ...HANDLES,
    })
    // 只留四个角的缩放点，拖动时保持等比
    if (movable) image.setControlsVisibility({ ml: false, mr: false, mt: false, mb: false, mtr: false })

    const old = this.images[slot]
    if (old) this.canvas.remove(old)
    this.images[slot] = image
    this.imageSrc[slot] = src
    this.imageBase[slot] = this.defaultPlacement(slot, image).scale
    this.canvas.add(image)
    this.placeImage(slot)
    this.reorder()
    this.canvas.requestRenderAll()
  }

  /** 根据 React 状态里的 transform 摆放；没有就回到模板默认位置 */
  private placeImage(slot: ImageSlot): void {
    const image = this.images[slot]
    if (!image) return
    const naturalWidth = image.width ?? 1
    const naturalHeight = image.height ?? 1

    if (slot === 'qr') {
      const size = L.qrCard.size - L.qrCard.inset * 2
      image.set({
        left: L.qrCard.left + L.qrCard.inset,
        top: L.qrCard.top + L.qrCard.inset,
        scaleX: size / naturalWidth,
        scaleY: size / naturalHeight,
      })
    } else {
      const saved = (slot === 'logo' ? this.state.logo : this.state.photo)?.transform
      const transform = saved ?? this.defaultPlacement(slot, image)
      image.set({ left: transform.left, top: transform.top })
      image.scale(transform.scale)
    }
    image.setCoords()
    if (slot === 'logo') this.syncChip()
  }

  /** 模板默认位置：Logo 在左上角按比例适配；照片贴右下角；二维码放进白卡片 */
  private defaultPlacement(slot: ImageSlot, image: FabricImage): Transform {
    const naturalWidth = image.width ?? 1
    const naturalHeight = image.height ?? 1
    if (slot === 'logo') {
      const scale = Math.min(L.logo.maxWidth / naturalWidth, L.logo.maxHeight / naturalHeight)
      return { left: L.logo.left, top: L.logo.top, scale }
    }
    if (slot === 'qr') {
      const size = L.qrCard.size - L.qrCard.inset * 2
      return { left: L.qrCard.left + L.qrCard.inset, top: L.qrCard.top + L.qrCard.inset, scale: size / naturalWidth }
    }
    const scale = Math.min(L.photo.maxWidth / naturalWidth, L.photo.maxHeight / naturalHeight)
    return {
      left: L.photo.right - naturalWidth * scale,
      top: L.photo.bottom - naturalHeight * scale,
      scale,
    }
  }

  // ---------- 文字层 ----------

  private buildLayer(): void {
    const { canvas, state, theme } = this
    for (const object of this.layer) canvas.remove(object)
    this.layer = []
    this.helpers = new WeakSet()
    this.chip = null
    this.qrCard = null

    const add = <T extends FabricObject>(object: T, isHelper = false): T => {
      object.set({ selectable: false, evented: false })
      if (isHelper) this.helpers.add(object)
      this.layer.push(object)
      canvas.add(object)
      return object
    }
    const paragraph = (text: string, o: ParagraphOptions, isHelper = false) =>
      add(
        new Textbox(text, {
          ...TOP_LEFT,
          left: o.left,
          top: o.top,
          width: o.width,
          splitByGrapheme: wrapByGrapheme(text),
          fontFamily: FONT,
          fontSize: o.fontSize,
          fontWeight: o.weight ?? 400,
          lineHeight: o.lineHeight ?? 1.3,
          fill: o.color,
        }),
        isHelper,
      )
    const line = (text: string, o: LineOptions, isHelper = false) =>
      add(
        new FabricText(text, {
          left: o.left,
          top: o.top,
          originX: o.originX ?? 'left',
          originY: o.originY ?? 'top',
          fontFamily: FONT,
          fontSize: o.fontSize,
          fontWeight: o.weight ?? 400,
          fill: o.color,
        }),
        isHelper,
      )
    const roundRect = (o: RectOptions, isHelper = false) =>
      add(
        new Rect({
          ...TOP_LEFT,
          left: o.left,
          top: o.top,
          width: o.width,
          height: o.height,
          rx: o.radius,
          ry: o.radius,
          fill: o.fill,
          stroke: o.stroke,
          strokeWidth: o.strokeWidth ?? 1,
          strokeDashArray: o.dash,
          shadow: o.shadow,
        }),
        isHelper,
      )
    /**
     * 内容为空时显示的虚线占位框。onLight 为 true 时用深色，画在白色卡片上才看得见。
     */
    const ghost = (
      left: number,
      top: number,
      width: number,
      height: number,
      text: string,
      onLight = false,
    ) => {
      const ink = onLight ? '20,33,61' : '255,255,255'
      roundRect(
        {
          left,
          top,
          width,
          height,
          radius: 14,
          fill: `rgba(${ink},0.04)`,
          stroke: `rgba(${ink},0.45)`,
          strokeWidth: 3,
          dash: [12, 8],
        },
        true,
      )
      line(
        text,
        {
          left: left + width / 2,
          top: top + height / 2,
          originX: 'center',
          originY: 'center',
          fontSize: 34,
          color: `rgba(${ink},0.45)`,
        },
        true,
      )
    }
    /** 文字缩到最小字号还是放不下时，用红框提示 */
    const warn = (box: Textbox) => {
      roundRect(
        {
          left: (box.left ?? 0) - 6,
          top: (box.top ?? 0) - 6,
          width: (box.width ?? 0) + 12,
          height: box.calcTextHeight() + 12,
          radius: 8,
          fill: 'transparent',
          stroke: '#ff4d4f',
          strokeWidth: 3,
          dash: [12, 8],
        },
        true,
      )
    }

    const texts: string[] = []

    // Logo 占位
    if (!state.logo) ghost(L.logo.left, L.logo.top, 300, L.logo.maxHeight, '上传 Logo')
    // 讲师照片占位
    if (!state.photo) ghost(L.photo.right - 300, L.photo.bottom - 540, 300, 540, '上传讲师照片')

    // 角标「直播预告」：先量出文字宽度，再画胶囊
    const tagWidth =
      (new FabricText(L.tag.text, { fontFamily: FONT, fontSize: L.tag.fontSize, fontWeight: 700 }).width ?? 0) +
      L.tag.padX * 2
    roundRect({ left: L.tag.left, top: L.tag.top, width: tagWidth, height: L.tag.height, radius: L.tag.height / 2, fill: theme.accent })
    line(L.tag.text, {
      left: L.tag.left + L.tag.padX,
      top: L.tag.top + L.tag.height / 2,
      originY: 'center',
      fontSize: L.tag.fontSize,
      weight: 700,
      color: theme.onAccent,
    })
    texts.push(L.tag.text)

    // 主标题：留空时沿用课程标题
    const headline = state.copy.headline.trim() || state.info.courseTitle.trim()
    const title = paragraph(headline || '主标题', {
      left: L.title.left,
      top: L.title.top,
      width: L.title.width,
      fontSize: L.title.fontSize,
      weight: 900,
      lineHeight: L.title.lineHeight,
      color: headline ? theme.text : theme.hint,
    }, !headline)
    if (headline && !this.fitText(title, L.title.fontSize * L.title.lineHeight * 2, L.title.minFontSize)) warn(title)
    texts.push(headline || '主标题')

    // 副标题
    const subtitleText = state.copy.subtitle.trim()
    const subtitle = paragraph(subtitleText || '一句话说明这场直播能带来什么', {
      left: L.subtitle.left,
      top: L.subtitle.top,
      width: L.subtitle.width,
      fontSize: L.subtitle.fontSize,
      lineHeight: L.subtitle.lineHeight,
      color: subtitleText ? theme.text : theme.hint,
    }, !subtitleText)
    if (subtitleText && !this.fitText(subtitle, L.subtitle.fontSize * L.subtitle.lineHeight * 2, L.subtitle.minFontSize)) warn(subtitle)
    texts.push(subtitleText)

    // 时间卡片
    // 没有选时间时，卡片、时钟和“直播时间”都只是版面占位，不进成图
    const timeText = state.startTime ? dayjs(state.startTime).format('M月DD日 ddd HH:mm') : ''
    const card = L.timeCard
    roundRect(
      {
        left: card.left,
        top: card.top,
        width: card.width,
        height: card.height,
        radius: card.radius,
        fill: theme.card,
        stroke: theme.cardBorder,
        strokeWidth: 2,
      },
      !timeText,
    )
    const clockX = card.left + 72
    const clockY = card.top + card.height / 2
    const hand: RectOptions = { left: 0, top: 0, width: 4, height: 16, radius: 2, fill: theme.onAccent }
    add(new Circle({ left: clockX, top: clockY, originX: 'center', originY: 'center', radius: 32, fill: theme.accent }), !timeText)
    add(new Circle({ left: clockX, top: clockY, originX: 'center', originY: 'center', radius: 23, fill: '', stroke: theme.onAccent, strokeWidth: 4 }), !timeText)
    roundRect({ ...hand, left: clockX - 2, top: clockY - 15 }, !timeText)
    roundRect({ ...hand, left: clockX - 1, top: clockY - 2, width: 13, height: 4 }, !timeText)

    line(L.time.text, {
      left: card.left + L.time.textLeft,
      top: card.top + L.time.labelTop,
      fontSize: L.time.labelSize,
      color: theme.subText,
    }, !timeText)
    line(timeText || '请选择直播时间', {
      left: card.left + L.time.textLeft,
      top: card.top + L.time.valueTop,
      fontSize: L.time.fontSize,
      weight: 700,
      color: timeText ? theme.text : theme.hint,
    }, !timeText)
    texts.push(L.time.text, timeText || '请选择直播时间')

    // 课程亮点：一条都没有时，标题只是占位
    const highlights = state.copy.highlights.map((item) => item.trim()).filter(Boolean).slice(0, 4)
    const noHighlights = highlights.length === 0
    roundRect(
      {
        left: L.section.left,
        top: L.section.top + 6,
        width: L.section.barWidth,
        height: L.section.barHeight,
        radius: L.section.barWidth / 2,
        fill: theme.accent,
      },
      noHighlights,
    )
    line(L.section.text, {
      left: L.section.left + L.section.barWidth + 18,
      top: L.section.top,
      fontSize: L.section.fontSize,
      weight: 700,
      color: theme.text,
    }, noHighlights)
    texts.push(L.section.text)

    const rows = Math.max(L.item.minRows, highlights.length)
    let rowTop = L.item.top
    for (let index = 0; index < rows; index++) {
      const text = highlights[index]
      const filled = text !== undefined
      const placeholder = `课程亮点 ${index + 1}`
      const box = paragraph(filled ? text : placeholder, {
        left: L.item.textLeft,
        top: rowTop,
        width: L.item.width,
        fontSize: L.item.fontSize,
        lineHeight: L.item.lineHeight,
        color: filled ? theme.text : theme.hint,
      }, !filled)
      const fits = this.fitText(box, L.item.fontSize * L.item.lineHeight * 2, L.item.minFontSize)
      if (filled && !fits) warn(box)
      texts.push(filled ? text : placeholder)

      const badgeY = rowTop + ((box.fontSize ?? L.item.fontSize) * L.item.lineHeight) / 2
      const badgeX = L.section.left + L.item.badgeSize / 2
      add(
        new Circle({
          left: badgeX,
          top: badgeY,
          originX: 'center',
          originY: 'center',
          radius: L.item.badgeSize / 2,
          fill: filled ? theme.accent : '',
          stroke: filled ? undefined : theme.ghostStroke,
          strokeWidth: filled ? 0 : 2,
        }),
        !filled,
      )
      line(String(index + 1), {
        left: badgeX,
        top: badgeY,
        originX: 'center',
        originY: 'center',
        fontSize: 26,
        weight: 700,
        color: filled ? theme.onAccent : theme.hint,
      }, !filled)
      rowTop += box.calcTextHeight() + L.item.gap
    }

    // 底部：二维码卡片、预约提示、讲师署名
    // 没有二维码时，卡片和“扫码预约”只是占位
    this.qrCard = roundRect(
      {
        left: L.qrCard.left,
        top: L.qrCard.top,
        width: L.qrCard.size,
        height: L.qrCard.size,
        radius: L.qrCard.radius,
        fill: '#ffffff',
        stroke: 'rgba(0,0,0,0.06)',
        shadow: new Shadow({ color: 'rgba(0,0,0,0.28)', blur: 28, offsetX: 0, offsetY: 10 }),
      },
      !state.qr,
    )
    if (!state.qr) {
      const inner = L.qrCard.size - L.qrCard.inset * 2
      ghost(L.qrCard.left + L.qrCard.inset, L.qrCard.top + L.qrCard.inset, inner, inner, '二维码', true)
    }
    line(L.qrLabel.text, {
      left: L.qrLabel.left,
      top: L.qrLabel.top,
      fontSize: L.qrLabel.fontSize,
      weight: 700,
      color: theme.text,
    }, !state.qr)
    texts.push(L.qrLabel.text)

    const name = state.info.lecturerName.trim()
    const nameBox = paragraph(name || L.name.placeholder, {
      left: L.name.left,
      top: L.name.top,
      width: L.name.width,
      fontSize: L.name.fontSize,
      weight: 700,
      lineHeight: L.name.lineHeight,
      color: name ? theme.text : theme.hint,
    }, !name)
    this.fitText(nameBox, L.name.fontSize * L.name.lineHeight, L.name.minFontSize)
    texts.push(name || L.name.placeholder)

    const titleText = state.info.lecturerTitle.trim()
    const titleBox = paragraph(titleText || L.lecturerTitle.placeholder, {
      left: L.lecturerTitle.left,
      top: L.lecturerTitle.top,
      width: L.lecturerTitle.width,
      fontSize: L.lecturerTitle.fontSize,
      lineHeight: L.lecturerTitle.lineHeight,
      color: titleText ? theme.text : theme.hint,
    }, !titleText)
    if (titleText && !this.fitText(titleBox, L.lecturerTitle.fontSize * L.lecturerTitle.lineHeight * 2, L.lecturerTitle.minFontSize)) warn(titleBox)
    texts.push(titleText)

    // Logo 底板：紧跟在 Logo 图片后面更新位置
    if (state.logoChip && this.images.logo) {
      this.chip = roundRect({
        left: 0,
        top: 0,
        width: 1,
        height: 1,
        radius: 18,
        fill: '#ffffff',
        shadow: new Shadow({ color: 'rgba(0,0,0,0.22)', blur: 20, offsetX: 0, offsetY: 6 }),
      })
      this.syncChip()
    }

    this.reorder()
    this.ensureFonts(texts.join(''))
    canvas.requestRenderAll()
  }

  /** 从基础字号逐级缩小，直到高度不超过 maxHeight；返回是否放得下 */
  private fitText(box: Textbox, maxHeight: number, minFontSize: number): boolean {
    const base = box.fontSize ?? minFontSize
    let size = base
    box.set('fontSize', size)
    while (box.calcTextHeight() > maxHeight + 0.5 && size > minFontSize) {
      size = Math.max(minFontSize, size - 2)
      box.set('fontSize', size)
    }
    return box.calcTextHeight() <= maxHeight + 0.5
  }

  /** 让用到的字所在的字体分片开始加载 */
  private ensureFonts(sample: string): void {
    if (!sample || !document.fonts?.load) return
    for (const weight of [400, 700, 900]) {
      void document.fonts.load(`${weight} 48px ${FONT_FAMILY}`, sample).catch(() => [])
    }
  }

  // ---------- 叠放顺序与 Logo 底板 ----------

  /**
   * 从后到前：背景、照片、二维码卡片、二维码、Logo 底板、Logo，文字层始终在最上面。
   * 背景是一张铺满画布的图片，必须最后再送回最底层，否则会盖住照片和 Logo。
   */
  private reorder(): void {
    const order = [
      this.images.logo,
      this.chip,
      this.images.qr,
      this.qrCard,
      this.images.photo,
    ].filter((object): object is FabricImage | Rect => object !== null && object !== undefined)
    for (const object of order) this.canvas.sendObjectToBack(object)
    if (this.background) this.canvas.sendObjectToBack(this.background)
  }

  private syncChip(): void {
    const logo = this.images.logo
    const chip = this.chip
    if (!logo || !chip) return
    const pad = L.logo.chipPadding
    const width = (logo.width ?? 0) * (logo.scaleX ?? 1)
    const height = (logo.height ?? 0) * (logo.scaleY ?? 1)
    chip.set({
      left: (logo.left ?? 0) - pad,
      top: (logo.top ?? 0) - pad,
      width: width + pad * 2,
      height: height + pad * 2,
    })
    chip.setCoords()
  }

  // ---------- 用户交互 ----------

  private slotOf(object: FabricObject | undefined): ImageSlot | null {
    if (!object || !(object instanceof FabricImage)) return null
    for (const slot of ['logo', 'photo', 'qr'] as const) {
      if (this.images[slot] === object) return slot
    }
    return null
  }

  /** 拖动和缩放过程中：保持等比、不缩得太小或太大、不出画面 */
  private handleTransformEvent = (event: { target?: FabricObject }) => {
    const object = event.target
    const slot = this.slotOf(object)
    if (!object || !slot || slot === 'qr') return

    const naturalWidth = object.width ?? 1
    const naturalHeight = object.height ?? 1
    const base = this.imageBase[slot] ?? 1
    const maxScale = Math.min(base * 3, (W - 16) / naturalWidth)
    const scale = Math.min(Math.max(object.scaleX ?? base, base * 0.25), maxScale)
    object.scale(scale)

    const pad = 8
    const width = naturalWidth * scale
    const height = naturalHeight * scale
    // 照片的下沿可以超出画面（裁掉一部分身体），但至少留住 55%
    const lowestTop = slot === 'photo' ? H - height * 0.55 - pad : H - height - pad
    object.set({
      left: Math.min(Math.max(object.left ?? 0, pad), W - width - pad),
      top: Math.max(pad, Math.min(object.top ?? 0, lowestTop)),
    })
    object.setCoords()
    if (slot === 'logo') this.syncChip()
  }

  /** 拖动或缩放结束后，把位置写回 React 状态 */
  private handleModified = (event: { target?: FabricObject }) => {
    const object = event.target
    const slot = this.slotOf(object)
    if (!object || !slot || slot === 'qr') return
    this.callbacks.onTransformChange?.(slot, {
      left: object.left ?? 0,
      top: object.top ?? 0,
      scale: object.scaleX ?? 1,
    })
  }

  /** 双击 Logo 或照片：回到模板默认位置 */
  private handleDoubleClick = (event: { target?: FabricObject }) => {
    const slot = this.slotOf(event.target)
    if (slot !== 'logo' && slot !== 'photo') return
    this.callbacks.onTransformChange?.(slot, null)
  }

  private handleFontsLoaded = () => {
    if (!this.disposed) this.buildLayer()
  }

  // ---------- 小工具 ----------

  private nextToken(key: string): number {
    const token = (this.tokens[key] ?? 0) + 1
    this.tokens[key] = token
    return token
  }

  private track<T>(task: Promise<T>): Promise<T> {
    this.pending.add(task)
    void task.finally(() => this.pending.delete(task)).catch(() => undefined)
    return task
  }
}

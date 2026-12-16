/**
 * 背景底图的生成：内置方案用 Canvas 画渐变和装饰，AI 背景叠一层压暗保证文字可读。
 * 两者都输出与海报同尺寸的图片，作为画布最底层的对象。
 */
import { loadImage } from '../image'
import type { Theme } from '../themes'
import { POSTER_HEIGHT as H, POSTER_WIDTH as W } from './template'

function createCanvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('当前浏览器不支持 Canvas')
  return [canvas, ctx]
}

/** 柔和的圆形光晕 */
function glow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  alpha: number,
) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius)
  gradient.addColorStop(0, color)
  gradient.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.globalCompositeOperation = 'lighter'
  ctx.fillStyle = gradient
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
  ctx.restore()
}

/** 几圈同心细线，给纯渐变增加一点层次 */
function rings(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radii: number[],
  color: string,
  width: number,
) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = width
  for (const radius of radii) {
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()
}

/** 内置背景：渐变 + 光晕 + 角落的同心圆线 */
export function renderPresetBackground(theme: Theme): string {
  const [canvas, ctx] = createCanvas()

  const gradient = ctx.createLinearGradient(0, 0, W, H)
  gradient.addColorStop(0, theme.gradient.from)
  gradient.addColorStop(1, theme.gradient.to)
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, W, H)

  glow(ctx, W * 0.95, H * 0.06, 680, theme.glow, 0.5)
  glow(ctx, W * 0.02, H * 0.94, 760, theme.glow, 0.38)
  rings(ctx, W + 30, -50, [250, 360, 470], theme.decoration, 2)
  rings(ctx, -50, H + 30, [300, 430, 560], theme.decoration, 2)

  return canvas.toDataURL('image/jpeg', 0.92)
}

/** AI 背景：按“铺满”缩放后叠一层压暗，让白色文字和底部的二维码卡片保持清晰 */
export async function composeAiBackground(url: string): Promise<string> {
  const image = await loadImage(url)
  const [canvas, ctx] = createCanvas()

  const scale = Math.max(W / image.naturalWidth, H / image.naturalHeight)
  const width = image.naturalWidth * scale
  const height = image.naturalHeight * scale
  ctx.drawImage(image, (W - width) / 2, (H - height) / 2, width, height)

  const top = ctx.createLinearGradient(0, 0, 0, H * 0.72)
  top.addColorStop(0, 'rgba(3,10,24,0.58)')
  top.addColorStop(1, 'rgba(3,10,24,0)')
  ctx.fillStyle = top
  ctx.fillRect(0, 0, W, H * 0.72)

  const bottom = ctx.createLinearGradient(0, H * 0.74, 0, H)
  bottom.addColorStop(0, 'rgba(3,10,24,0)')
  bottom.addColorStop(1, 'rgba(3,10,24,0.52)')
  ctx.fillStyle = bottom
  ctx.fillRect(0, H * 0.74, W, H * 0.26)

  return canvas.toDataURL('image/jpeg', 0.9)
}

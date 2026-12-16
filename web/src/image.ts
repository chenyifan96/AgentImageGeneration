import type { StoredImage } from './types'

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    // 同源图片带上这一项没有副作用；跨域部署时没有它就无法读取像素
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('图片加载失败'))
    img.src = src
  })
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('图片处理失败'))),
      type,
      quality,
    )
  })
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  // 分块拼接，避免 String.fromCharCode 一次接收过多参数
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return `data:${blob.type || 'image/png'};base64,${btoa(binary)}`
}

export function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  return fetch(dataUrl).then((res) => res.blob())
}

export interface PrepareOptions {
  /** 压缩后长边的最大像素 */
  maxSide?: number
  /** PNG、WebP 来源保留透明通道 */
  keepAlpha?: boolean
}

/**
 * 读取用户上传的图片：校正方向、压缩到合适尺寸，转成 data URL。
 * 照片统一转成 JPEG；Logo 和二维码需要透明通道，保留 PNG。
 */
export async function prepareImage(
  file: File,
  opts: PrepareOptions = {},
): Promise<StoredImage> {
  const maxSide = opts.maxSide ?? 1600
  const objectUrl = URL.createObjectURL(file)
  let source: HTMLImageElement
  try {
    source = await loadImage(objectUrl)
  } catch {
    throw new Error('无法识别这张图片，请换 JPG 或 PNG 格式')
  } finally {
    URL.revokeObjectURL(objectUrl)
  }

  const ratio = Math.min(1, maxSide / Math.max(source.naturalWidth, source.naturalHeight))
  const width = Math.max(1, Math.round(source.naturalWidth * ratio))
  const height = Math.max(1, Math.round(source.naturalHeight * ratio))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('当前浏览器不支持图片处理')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, width, height)

  const keepAlpha = opts.keepAlpha && /png|webp|svg/.test(file.type)
  const blob = await canvasToBlob(canvas, keepAlpha ? 'image/png' : 'image/jpeg', 0.92)
  return { src: await blobToDataUrl(blob), width, height }
}

/** 把图片转成 data URL 形式并读出尺寸（用于后端返回的抠图结果） */
export async function blobToStoredImage(blob: Blob): Promise<StoredImage> {
  const src = await blobToDataUrl(blob)
  const img = await loadImage(src)
  return { src, width: img.naturalWidth, height: img.naturalHeight }
}

/** 内容哈希，用来识别“同一张照片”。优先用 SHA-256；非 HTTPS 环境下退化为普通哈希。 */
export async function hashOf(dataUrl: string): Promise<string> {
  if (globalThis.crypto?.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(dataUrl))
    return [...new Uint8Array(digest)]
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
  }
  // 两路 FNV 变体拼成 64 位，只用于本地缓存键
  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b9
  for (let i = 0; i < dataUrl.length; i++) {
    const c = dataUrl.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0
    h2 = Math.imul(h2 ^ ((c + i) & 0xffff), 0x85ebca6b) >>> 0
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')
}

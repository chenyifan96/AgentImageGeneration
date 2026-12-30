import type {
  AuthSession,
  BackgroundResult,
  BackgroundStyles,
  CourseInfo,
  Health,
  PosterCopy,
} from './types'

export class ApiError extends Error {
  code: string
  status: number

  constructor(code: string, message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
  }
}

// ---------- 登录令牌 ----------

const TOKEN_KEY = 'poster.token'

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token)
}

export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY)
}

/** 令牌失效（401）时的全局回调，由 App 注册：切回登录页 */
let onUnauthorized: (() => void) | null = null

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler
}

/**
 * 把失败的响应翻译成给使用者看的提示。
 * 后端的错误格式是 {"detail": "…"} 或 {"detail": {"code", "message"}}；
 * 开发服务器的代理连不上后端时也会返回 502，但响应体不是 JSON，所以状态码的判断要放在解析之后单独做。
 */
async function readError(res: Response): Promise<ApiError> {
  let code = String(res.status)
  let message = ''
  try {
    const body = await res.json()
    const detail = body?.detail
    if (typeof detail === 'string') {
      message = detail
    } else if (detail && typeof detail.message === 'string') {
      message = detail.message
      if (detail.code) code = String(detail.code)
    }
  } catch {
    // 响应体不是 JSON，按下面的状态码规则给提示
  }
  if (!message) {
    message = [502, 503, 504].includes(res.status)
      ? '连不上后端服务，请确认已运行 python main.py'
      : `请求失败（HTTP ${res.status}）`
  }
  return new ApiError(code, message, res.status)
}

async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init)
  } catch {
    throw new ApiError('network', '连不上后端服务，请确认已运行 python main.py', 0)
  }
}

async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
  const token = getToken()
  const headers = new Headers(init.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const res = await send(url, { ...init, headers })
  if (!res.ok) {
    // 登录态失效：清掉令牌并通知界面切回登录页（登录接口自身的 401 不带令牌，不触发）
    if (res.status === 401 && token) {
      clearToken()
      onUnauthorized?.()
    }
    throw await readError(res)
  }
  return (await res.json()) as T
}

const JSON_HEADERS = { 'Content-Type': 'application/json' }

export const api = {
  health: () => request<Health>('/api/health'),

  register: (username: string, password: string) =>
    request<AuthSession>('/api/auth/register', {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ username, password }),
    }),

  login: (username: string, password: string) =>
    request<AuthSession>('/api/auth/login', {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ username, password }),
    }),

  me: () => request<{ username: string }>('/api/auth/me'),

  generateCopy: (info: CourseInfo) =>
    request<PosterCopy>('/api/copy', {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify(info),
    }),

  backgroundStyles: () => request<BackgroundStyles>('/api/background/styles'),

  generateBackground: (styleId: string, refresh: boolean) =>
    request<BackgroundResult>('/api/background/generate', {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ styleId, refresh }),
    }),

  /** 上传照片，返回去掉背景的图片 */
  async matte(image: Blob): Promise<Blob> {
    const form = new FormData()
    form.append('file', image, 'photo.jpg')
    const res = await send('/api/matte', { method: 'POST', body: form })
    if (!res.ok) throw await readError(res)
    return res.blob()
  },
}

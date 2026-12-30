import { Alert, App as AntdApp, Button, Tabs } from 'antd'
import dayjs from 'dayjs'
import { useCallback, useEffect, useState } from 'react'
import { api, clearToken, getToken, setUnauthorizedHandler } from './api'
import { AiCopyModal } from './components/AiCopyModal'
import { BackgroundPanel } from './components/BackgroundPanel'
import { CopyPanel } from './components/CopyPanel'
import { LoginView } from './components/LoginView'
import { MaterialsPanel } from './components/MaterialsPanel'
import { PosterCanvas } from './components/PosterCanvas'
import { blobToStoredImage, dataUrlToBlob, hashOf, prepareImage } from './image'
import { emptyState, sampleContent } from './sample'
import {
  listRecentPhotos,
  loadAiBackgrounds,
  loadStored,
  removeStored,
  saveAiBackground,
  saveRecentPhoto,
  saveStored,
  STORAGE_KEYS,
} from './storage'
import { aiTheme, PRESETS } from './themes'
import type {
  BackgroundStyle,
  Health,
  PhotoRecord,
  PhotoSlot,
  PosterCopy,
  PosterState,
  StoredImage,
  Transform,
} from './types'

const describe = (error: unknown) => (error instanceof Error ? error.message : '操作失败，请重试')

export default function App() {
  const { message } = AntdApp.useApp()
  const [state, setState] = useState<PosterState>(emptyState)
  const [health, setHealth] = useState<Health | null>(null)
  const [backendError, setBackendError] = useState<string | null>(null)
  // 账号体系：user 为 null 表示未登录；只在后端启用认证时展示登录页
  const [user, setUser] = useState<string | null>(null)
  const [loginNeeded, setLoginNeeded] = useState(false)
  const [authChecking, setAuthChecking] = useState(false)
  const [styles, setStyles] = useState<BackgroundStyle[] | null>(null)
  const [recentPhotos, setRecentPhotos] = useState<PhotoRecord[]>([])
  const [generatingCopy, setGeneratingCopy] = useState(false)
  const [draft, setDraft] = useState<PosterCopy | null>(null)
  const [generatingBackground, setGeneratingBackground] = useState<string | null>(null)
  /** 这台电脑上生成过的 AI 背景：风格 id → 图片 */
  const [aiBackgrounds, setAiBackgrounds] = useState<Record<string, string>>({})

  const aiEnabled = health?.aiEnabled === true
  const patch = useCallback(
    (partial: Partial<PosterState>) => setState((prev) => ({ ...prev, ...partial })),
    [],
  )

  // 启动：检查后端，恢复这台电脑上记住的 Logo 和二维码
  useEffect(() => {
    let cancelled = false
    api
      .health()
      .then((result) => {
        if (cancelled) return
        setHealth(result)
        // 后端启用了账号体系：有令牌就换用户名，没有就去登录页
        if (result.authEnabled) {
          if (getToken()) {
            setAuthChecking(true)
            api
              .me()
              .then((me) => {
                if (!cancelled) setUser(me.username)
              })
              .catch(() => undefined)
              .finally(() => {
                if (!cancelled) setAuthChecking(false)
              })
          } else {
            setLoginNeeded(true)
          }
        }
        return api
          .backgroundStyles()
          .then((res) => setStyles(res.styles))
          .catch(() => undefined)
      })
      .catch((error: unknown) => {
        if (!cancelled) setBackendError(describe(error))
      })
    void (async () => {
      const [logo, qr, logoChip, backgrounds] = await Promise.all([
        loadStored<StoredImage>(STORAGE_KEYS.logo),
        loadStored<StoredImage>(STORAGE_KEYS.qr),
        loadStored<boolean>(STORAGE_KEYS.logoChip),
        loadAiBackgrounds(),
      ])
      const recent = await listRecentPhotos()
      if (cancelled) return
      setState((prev) => ({
        ...prev,
        logo: logo ? { ...logo, transform: null } : null,
        qr: qr ?? null,
        logoChip: Boolean(logoChip),
      }))
      setRecentPhotos(recent)
      setAiBackgrounds(backgrounds)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // 令牌在别处失效（请求返回 401）：切回登录页
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null)
      setLoginNeeded(true)
    })
    return () => setUnauthorizedHandler(null)
  }, [])

  const authGate = health?.authEnabled === true

  function handleAuthSuccess(username: string) {
    setUser(username)
    setLoginNeeded(false)
  }

  function logout() {
    clearToken()
    setUser(null)
    setLoginNeeded(true)
  }

  // ---------- 文案 ----------

  async function generateCopy() {
    setGeneratingCopy(true)
    try {
      setDraft(await api.generateCopy(state.info))
    } catch (error) {
      message.error(describe(error))
    } finally {
      setGeneratingCopy(false)
    }
  }

  function applyDraft() {
    if (!draft) return
    patch({
      copy: {
        headline: draft.headline.trim(),
        subtitle: draft.subtitle.trim(),
        highlights: draft.highlights.map((item) => item.trim()).filter(Boolean),
      },
    })
    setDraft(null)
  }

  function loadSample() {
    const startTime = dayjs().add(2, 'day').hour(20).minute(0).second(0).millisecond(0)
    patch({ info: { ...sampleContent.info }, copy: { ...sampleContent.copy, highlights: [...sampleContent.copy.highlights] }, startTime: startTime.toISOString() })
  }

  function clearContent() {
    patch({
      info: { ...emptyState.info },
      copy: { headline: '', subtitle: '', highlights: [] },
      startTime: null,
    })
  }

  // ---------- Logo 与二维码 ----------

  async function handleLogoFile(file: File) {
    try {
      const image = await prepareImage(file, { maxSide: 1200, keepAlpha: true })
      patch({ logo: { ...image, transform: null } })
      void saveStored(STORAGE_KEYS.logo, image)
    } catch (error) {
      message.error(describe(error))
    }
  }

  function handleRemoveLogo() {
    patch({ logo: null })
    void removeStored(STORAGE_KEYS.logo)
  }

  function handleLogoChip(value: boolean) {
    patch({ logoChip: value })
    void saveStored(STORAGE_KEYS.logoChip, value)
  }

  async function handleQrFile(file: File) {
    try {
      const image = await prepareImage(file, { maxSide: 800, keepAlpha: true })
      patch({ qr: image })
      void saveStored(STORAGE_KEYS.qr, image)
    } catch (error) {
      message.error(describe(error))
    }
  }

  function handleRemoveQr() {
    patch({ qr: null })
    void removeStored(STORAGE_KEYS.qr)
  }

  // ---------- 讲师照片与去背景 ----------

  /** 调用后端去背景；结果写回状态并记到“最近用过的照片” */
  async function requestMatting(photo: PhotoSlot) {
    const { hash } = photo
    setState((prev) =>
      prev.photo?.hash === hash ? { ...prev, photo: { ...prev.photo, status: 'matting', error: undefined } } : prev,
    )
    try {
      const blob = await api.matte(await dataUrlToBlob(photo.original.src))
      const cutout = await blobToStoredImage(blob)
      setState((prev) =>
        prev.photo?.hash === hash
          ? { ...prev, photo: { ...prev.photo, cutout, useCutout: true, status: 'ready', transform: null } }
          : prev,
      )
      await saveRecentPhoto(hash, { hash, original: photo.original, cutout, savedAt: Date.now() })
      setRecentPhotos(await listRecentPhotos())
    } catch (error) {
      setState((prev) =>
        prev.photo?.hash === hash
          ? { ...prev, photo: { ...prev.photo, status: 'failed', error: describe(error) } }
          : prev,
      )
    }
  }

  async function handlePhotoFile(file: File) {
    let original: StoredImage
    try {
      original = await prepareImage(file, { maxSide: 1280 })
    } catch (error) {
      message.error(describe(error))
      return
    }
    const hash = await hashOf(original.src)
    // 同一张照片以前处理过的话，直接用上次的结果
    const cached = await loadStored<PhotoRecord>(`photo:${hash}`)
    const photo: PhotoSlot = {
      original,
      hash,
      cutout: cached?.cutout ?? null,
      useCutout: Boolean(cached?.cutout),
      status: 'ready',
      transform: null,
    }
    patch({ photo })
    if (!cached?.cutout && aiEnabled) await requestMatting(photo)
  }

  function handlePickRecent(record: PhotoRecord) {
    patch({
      photo: {
        original: record.original,
        hash: record.hash,
        cutout: record.cutout,
        useCutout: Boolean(record.cutout),
        status: 'ready',
        transform: null,
      },
    })
  }

  // ---------- 背景 ----------

  function handlePickPreset(id: string) {
    patch({ themeId: id, aiBackground: null })
  }

  /**
   * 选一种 AI 背景。这台电脑上生成过的直接复用，不用等也不用再花钱；
   * 只有第一次用某个风格、或者点了“换一张”时才请后端生成。
   */
  async function pickAiBackground(style: BackgroundStyle, refresh: boolean) {
    const cached = aiBackgrounds[style.id]
    if (!refresh && cached) {
      patch({ aiBackground: { styleId: style.id, src: cached } })
      return
    }
    if (generatingBackground) return
    setGeneratingBackground(style.id)
    try {
      const result = await api.generateBackground(style.id, refresh)
      setAiBackgrounds((prev) => ({ ...prev, [style.id]: result.image }))
      void saveAiBackground(style.id, result.image)
      patch({ aiBackground: { styleId: style.id, src: result.image } })
    } catch (error) {
      message.error(describe(error))
    } finally {
      setGeneratingBackground(null)
    }
  }

  // ---------- 画布上的拖动 ----------

  const handleTransformChange = useCallback(
    (slot: 'logo' | 'photo', transform: Transform | null) => {
      setState((prev) => {
        if (slot === 'logo') {
          return prev.logo ? { ...prev, logo: { ...prev.logo, transform } } : prev
        }
        return prev.photo ? { ...prev, photo: { ...prev.photo, transform } } : prev
      })
    },
    [],
  )

  const activeStyle = state.aiBackground ? styles?.find((style) => style.id === state.aiBackground?.styleId) : undefined
  const theme = state.aiBackground
    ? aiTheme(activeStyle?.accent ?? '')
    : (PRESETS.find((item) => item.id === state.themeId) ?? PRESETS[0]!)

  const statusTag = backendError ? (
    <span className="status is-error">后端未连接</span>
  ) : aiEnabled ? (
    <span className="status is-ok">AI 已就绪</span>
  ) : health ? (
    <span className="status is-warn">未配置 API Key</span>
  ) : null

  // 后端启用账号体系时：先校验已有令牌（短暂空白避免闪登录页），未登录就只渲染登录页
  if (authGate && authChecking) return <div className="app" />
  if (authGate && loginNeeded) return <LoginView onSuccess={handleAuthSuccess} />

  return (
    <div className="app">
      <header className="app-header">
        <div className="app-title">
          <img src="/favicon.svg" alt="" />
          直播预告图生成器
        </div>
        <div className="app-meta">
          {authGate && user && (
            <span className="app-user">
              {user}
              <Button type="link" size="small" onClick={logout}>
                退出
              </Button>
            </span>
          )}
          {aiEnabled && health && (
            <span className="app-models">
              {health.textModel} · {health.imageModel}
            </span>
          )}
          {statusTag}
        </div>
      </header>

      {backendError && (
        <Alert
          className="app-banner"
          type="error"
          showIcon
          title={backendError}
          description="填写、预览和下载不受影响。AI 文案、AI 背景和照片去背景需要先启动后端：在项目根目录运行 python main.py。"
        />
      )}

      <main className="app-body">
        <aside className="app-side">
          <Tabs
            defaultActiveKey="copy"
            items={[
              {
                key: 'copy',
                label: '文案',
                children: (
                  <CopyPanel
                    state={state}
                    aiEnabled={aiEnabled}
                    generating={generatingCopy}
                    onChange={patch}
                    onGenerate={() => void generateCopy()}
                    onLoadSample={loadSample}
                    onClear={clearContent}
                  />
                ),
              },
              {
                key: 'materials',
                label: '素材',
                children: (
                  <MaterialsPanel
                    state={state}
                    aiEnabled={aiEnabled}
                    recent={recentPhotos}
                    onLogoFile={(file) => void handleLogoFile(file)}
                    onRemoveLogo={handleRemoveLogo}
                    onLogoChip={handleLogoChip}
                    onPhotoFile={(file) => void handlePhotoFile(file)}
                    onRemovePhoto={() => patch({ photo: null })}
                    onUseCutout={(value) =>
                      setState((prev) => (prev.photo ? { ...prev, photo: { ...prev.photo, useCutout: value } } : prev))
                    }
                    onMatte={() => state.photo && void requestMatting(state.photo)}
                    onPickRecent={handlePickRecent}
                    onQrFile={(file) => void handleQrFile(file)}
                    onRemoveQr={handleRemoveQr}
                    onResetTransform={(slot) => handleTransformChange(slot, null)}
                  />
                ),
              },
              {
                key: 'background',
                label: '背景',
                children: (
                  <BackgroundPanel
                    state={state}
                    styles={styles}
                    aiEnabled={aiEnabled}
                    generating={generatingBackground}
                    cached={aiBackgrounds}
                    onPickPreset={handlePickPreset}
                    onPickAi={(style) => void pickAiBackground(style, false)}
                    onShuffle={(styleId) => {
                      const style = styles?.find((item) => item.id === styleId)
                      if (style) void pickAiBackground(style, true)
                    }}
                  />
                ),
              },
            ]}
          />
        </aside>

        <PosterCanvas state={state} theme={theme} onTransformChange={handleTransformChange} />
      </main>

      <AiCopyModal
        open={draft !== null}
        draft={draft}
        regenerating={generatingCopy}
        onChange={setDraft}
        onClose={() => setDraft(null)}
        onApply={applyDraft}
        onRegenerate={() => void generateCopy()}
      />
    </div>
  )
}

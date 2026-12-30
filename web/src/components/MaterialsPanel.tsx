import { Alert, Button, Switch } from 'antd'
import { useEffect, useState } from 'react'
import type { PhotoRecord, PhotoSlot, PosterState } from '../types'
import { ImageUploader } from './ImageUploader'
import { Field, Section } from './ui'

interface Props {
  state: PosterState
  aiEnabled: boolean
  recent: PhotoRecord[]
  onLogoFile: (file: File) => void
  onRemoveLogo: () => void
  onLogoChip: (value: boolean) => void
  onPhotoFile: (file: File) => void
  onRemovePhoto: () => void
  onUseCutout: (value: boolean) => void
  onMatte: () => void
  onPickRecent: (record: PhotoRecord) => void
  onQrFile: (file: File) => void
  onRemoveQr: () => void
  onResetTransform: (slot: 'logo' | 'photo') => void
}

/** 去背景进度里的秒数 */
function Elapsed() {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setSeconds((value) => value + 1), 1000)
    return () => clearInterval(timer)
  }, [])
  return <>{seconds}</>
}

function PhotoStatus({
  photo,
  aiEnabled,
  onUseCutout,
  onMatte,
}: {
  photo: PhotoSlot
  aiEnabled: boolean
  onUseCutout: (value: boolean) => void
  onMatte: () => void
}) {
  if (photo.status === 'matting') {
    return (
      <Alert
        className="uploader-status"
        type="info"
        showIcon
        title={<>正在去背景，已用时 {<Elapsed />} 秒</>}
        description="通常需要 10–20 秒，期间可以先填写其他内容。"
      />
    )
  }
  if (photo.status === 'failed') {
    return (
      <Alert
        className="uploader-status"
        type="warning"
        showIcon
        title="去背景失败"
        description={photo.error}
        action={
          <Button size="small" onClick={onMatte}>
            重试
          </Button>
        }
      />
    )
  }
  if (!photo.cutout) {
    return (
      <div className="inline-note">
        {aiEnabled ? (
          <>
            这张照片还没有去背景的结果。
            <Button type="link" size="small" onClick={onMatte}>
              开始去背景
            </Button>
          </>
        ) : (
          'AI 功能暂不可用，暂时只能使用原图。'
        )}
      </div>
    )
  }
  return (
    <div className="switch-row">
      <Switch checked={photo.useCutout} onChange={onUseCutout} />
      <span>去背景</span>
      <span className="muted">关闭后使用原图</span>
    </div>
  )
}

export function MaterialsPanel({
  state,
  aiEnabled,
  recent,
  onLogoFile,
  onRemoveLogo,
  onLogoChip,
  onPhotoFile,
  onRemovePhoto,
  onUseCutout,
  onMatte,
  onPickRecent,
  onQrFile,
  onRemoveQr,
  onResetTransform,
}: Props) {
  const { logo, photo, qr } = state
  const photoPreview = photo && (!photo.useCutout || !photo.cutout) ? photo.original : photo?.cutout ?? null
  const others = recent.filter((record) => record.hash !== photo?.hash)

  return (
    <div className="panel">
      <Section title="Logo" step="01">
        <ImageUploader
          label="品牌 Logo"
          hint="建议用透明底的 PNG"
          image={logo}
          darkChecker
          onFile={onLogoFile}
          onRemove={onRemoveLogo}
        >
          <div className="switch-row">
            <Switch checked={state.logoChip} disabled={!logo} onChange={onLogoChip} />
            <span>Logo 加白底</span>
            <span className="muted">深色背景上看不清 Logo 时打开</span>
          </div>
          {logo?.transform && (
            <Button type="link" size="small" className="reset-link" onClick={() => onResetTransform('logo')}>
              Logo 恢复默认位置
            </Button>
          )}
        </ImageUploader>
      </Section>

      <Section title="讲师照片" step="02">
        <ImageUploader
          label="照片"
          hint="JPG 或 PNG，人物尽量完整"
          image={photoPreview}
          checker={Boolean(photo?.useCutout && photo?.cutout)}
          onFile={onPhotoFile}
          onRemove={onRemovePhoto}
        >
          {photo && <PhotoStatus photo={photo} aiEnabled={aiEnabled} onUseCutout={onUseCutout} onMatte={onMatte} />}
          {photo?.transform && (
            <Button type="link" size="small" className="reset-link" onClick={() => onResetTransform('photo')}>
              照片恢复默认位置
            </Button>
          )}
        </ImageUploader>
        {others.length > 0 && (
          <Field label="最近用过的照片">
            <div className="recent-list">
              {others.map((record) => (
                <button
                  key={record.hash}
                  type="button"
                  className="recent-item"
                  title="点击使用这张照片"
                  onClick={() => onPickRecent(record)}
                >
                  <img src={record.original.src} alt="最近用过的照片" />
                </button>
              ))}
            </div>
          </Field>
        )}
      </Section>

      <Section title="二维码" step="03">
        <ImageUploader
          label="预约二维码"
          hint="正方形、清晰可扫的图片"
          image={qr}
          onFile={onQrFile}
          onRemove={onRemoveQr}
        >
          <div className="inline-note muted">位置固定在左下角，以保证能被扫到。</div>
        </ImageUploader>
      </Section>
    </div>
  )
}

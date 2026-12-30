import { PictureOutlined, SyncOutlined } from '@ant-design/icons'
import { Alert, Button, Upload } from 'antd'
import { useState, type ReactNode } from 'react'
import type { StoredImage } from '../types'

interface Props {
  label: string
  hint: string
  image?: StoredImage | null
  /** 透明图片（去背景后的照片）用棋盘格底显示 */
  checker?: boolean
  /** 浅色 Logo 在白色预览区上看不见：Logo 用深色棋盘格底 */
  darkChecker?: boolean
  onFile: (file: File) => void
  onRemove?: () => void
  children?: ReactNode
}

const ACCEPT = 'image/jpeg,image/png,image/webp'

export function ImageUploader({ label, hint, image, checker, darkChecker, onFile, onRemove, children }: Props) {
  const [error, setError] = useState<string | null>(null)

  function handleBeforeUpload(file: File) {
    setError(null)
    // 返回 false：不自动上传，交给调用方处理
    try {
      onFile(file)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '图片处理失败')
    }
    return false
  }

  return (
    <div className="uploader">
      <div className="uploader-head">
        <span className="uploader-label">{label}</span>
        {image && onRemove && (
          <Button type="link" size="small" onClick={onRemove}>
            移除
          </Button>
        )}
      </div>
      <Upload.Dragger
        className={`uploader-zone${checker ? ' is-checker' : ''}${darkChecker && image ? ' is-dark-checker' : ''}`}
        accept={ACCEPT}
        maxCount={1}
        showUploadList={false}
        beforeUpload={handleBeforeUpload}
      >
        {image ? (
          <>
            <img className="uploader-preview" src={image.src} alt={label} />
            <div className="uploader-overlay">
              <SyncOutlined />
              <span>点击或拖拽更换</span>
            </div>
          </>
        ) : (
          <div className="uploader-empty">
            <PictureOutlined />
            <span>点击或拖拽上传</span>
            <span className="uploader-hint">{hint}</span>
          </div>
        )}
      </Upload.Dragger>
      {error && (
        <Alert
          className="uploader-error"
          type="error"
          showIcon
          closable
          title={error}
          onClose={() => setError(null)}
        />
      )}
      {children}
    </div>
  )
}

import { Alert, Button, Input, Modal } from 'antd'
import { Field } from './ui'
import type { PosterCopy } from '../types'

interface Props {
  open: boolean
  draft: PosterCopy | null
  regenerating: boolean
  onChange: (draft: PosterCopy) => void
  onClose: () => void
  onApply: () => void
  onRegenerate: () => void
}

/** AI 文案先在这里预览和修改，点“采用”才写回表单 */
export function AiCopyModal({
  open,
  draft,
  regenerating,
  onChange,
  onClose,
  onApply,
  onRegenerate,
}: Props) {
  if (!draft) return null

  return (
    <Modal
      open={open}
      title="AI 文案"
      width={640}
      maskClosable={false}
      onCancel={onClose}
      footer={
        <div className="modal-footer">
          <Button onClick={onClose}>放弃</Button>
          <Button loading={regenerating} onClick={onRegenerate}>
            重新生成
          </Button>
          <Button type="primary" disabled={regenerating || !draft.headline.trim()} onClick={onApply}>
            采用
          </Button>
        </div>
      }
    >
      <Alert
        className="modal-alert"
        type="info"
        showIcon
        title="文案只根据你填写的课程信息改写。采用之后可以在左侧继续手动修改。"
      />
      <Field label="主标题">
        <Input
          value={draft.headline}
          maxLength={24}
          showCount
          onChange={(event) => onChange({ ...draft, headline: event.target.value })}
        />
      </Field>
      <Field label="副标题">
        <Input
          value={draft.subtitle}
          maxLength={48}
          showCount
          onChange={(event) => onChange({ ...draft, subtitle: event.target.value })}
        />
      </Field>
      <Field
        label="课程亮点"
        trailing={
          draft.highlights.length < 4 && (
            <Button
              size="small"
              type="link"
              onClick={() => onChange({ ...draft, highlights: [...draft.highlights, ''] })}
            >
              再加一条
            </Button>
          )
        }
      >
        <div className="highlight-list">
          {draft.highlights.map((item, index) => (
            <Input
              key={index}
              allowClear
              prefix={<span className="highlight-index">{index + 1}</span>}
              value={item}
              maxLength={24}
              onChange={(event) => {
                const next = [...draft.highlights]
                next[index] = event.target.value
                onChange({ ...draft, highlights: next })
              }}
            />
          ))}
        </div>
      </Field>
    </Modal>
  )
}

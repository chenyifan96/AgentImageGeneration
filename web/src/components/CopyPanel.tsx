import { ThunderboltOutlined } from '@ant-design/icons'
import { Button, DatePicker, Input, Tooltip } from 'antd'
import dayjs from 'dayjs'
import type { CourseInfo, PosterCopy, PosterState } from '../types'
import { Field, Section } from './ui'

interface Props {
  state: PosterState
  aiEnabled: boolean
  generating: boolean
  onChange: (patch: Partial<PosterState>) => void
  onGenerate: () => void
  onLoadSample: () => void
  onClear: () => void
}

/** 去掉末尾空着的亮点输入框 */
function trimHighlights(list: string[]): string[] {
  const end = list.findLastIndex((value) => value.trim() !== '')
  return end === -1 ? [] : list.slice(0, end + 1)
}

const HIGHLIGHT_SLOTS = [0, 1, 2, 3]

export function CopyPanel({
  state,
  aiEnabled,
  generating,
  onChange,
  onGenerate,
  onLoadSample,
  onClear,
}: Props) {
  const { info, copy } = state
  const setInfo = (patch: Partial<CourseInfo>) => onChange({ info: { ...info, ...patch } })
  const setCopy = (patch: Partial<PosterCopy>) => onChange({ copy: { ...copy, ...patch } })

  const hasSource = Boolean(info.courseTitle.trim() || info.courseContent.trim())
  const aiHint = !aiEnabled
    ? 'AI 功能暂不可用：请先启动后端并配置 API Key'
    : !hasSource
      ? '先填写课程标题或课程内容'
      : ''

  return (
    <div className="panel">
      <div className="panel-actions">
        <Button type="link" size="small" onClick={onLoadSample}>
          填入示例
        </Button>
        <Button type="link" size="small" onClick={onClear}>
          清空文案
        </Button>
      </div>

      <Section title="课程信息" hint="AI 生成文案的依据" step="01">
        <Field label="课程标题">
          <Input
            value={info.courseTitle}
            maxLength={40}
            placeholder="例如：AI 工具实操课"
            onChange={(event) => setInfo({ courseTitle: event.target.value })}
          />
        </Field>
        <Field label="课程内容">
          <Input.TextArea
            rows={4}
            value={info.courseContent}
            maxLength={500}
            showCount
            placeholder="这门课讲什么、适合谁来听"
            onChange={(event) => setInfo({ courseContent: event.target.value })}
          />
        </Field>
        <div className="field-grid">
          <Field label="讲师姓名">
            <Input
              value={info.lecturerName}
              maxLength={6}
              placeholder="显示在海报上"
              onChange={(event) => setInfo({ lecturerName: event.target.value })}
            />
          </Field>
          <Field label="讲师头衔">
            <Input
              value={info.lecturerTitle}
              maxLength={20}
              placeholder="例如：效率工具专家"
              onChange={(event) => setInfo({ lecturerTitle: event.target.value })}
            />
          </Field>
        </div>
        <Field label="讲师简介">
          <Input.TextArea
            rows={2}
            value={info.lecturerBio}
            maxLength={200}
            placeholder="只供 AI 参考，不会直接显示在海报上"
            onChange={(event) => setInfo({ lecturerBio: event.target.value })}
          />
        </Field>
        <Field label="直播时间">
          <DatePicker
            showTime={{ format: 'HH:mm' }}
            format="YYYY-MM-DD HH:mm"
            value={state.startTime ? dayjs(state.startTime) : null}
            placeholder="选择直播时间"
            status={state.startTime ? undefined : 'warning'}
            onChange={(value) => onChange({ startTime: value ? value.toISOString() : null })}
          />
        </Field>
        <Field label="对文案的额外要求">
          <Input
            value={info.extraRequest}
            maxLength={100}
            placeholder="可选，例如：突出限时福利"
            onChange={(event) => setInfo({ extraRequest: event.target.value })}
          />
        </Field>
        <Tooltip title={aiHint}>
          <Button
            type="primary"
            block
            icon={<ThunderboltOutlined />}
            loading={generating}
            disabled={!aiEnabled || !hasSource}
            onClick={onGenerate}
          >
            AI 生成文案
          </Button>
        </Tooltip>
      </Section>

      <Section title="海报文案" hint="显示在海报上的内容" step="02">
        <Field label="主标题">
          <Input
            value={copy.headline}
            maxLength={24}
            showCount
            placeholder={info.courseTitle.trim() ? '留空则与课程标题相同' : '例如：运营提效实战'}
            onChange={(event) => setCopy({ headline: event.target.value })}
          />
        </Field>
        <Field label="副标题">
          <Input
            value={copy.subtitle}
            maxLength={48}
            showCount
            placeholder="一句话说明这场直播能带来什么"
            onChange={(event) => setCopy({ subtitle: event.target.value })}
          />
        </Field>
        <Field label="课程亮点">
          <div className="highlight-list">
            {HIGHLIGHT_SLOTS.map((index) => (
              <Input
                key={index}
                allowClear
                prefix={<span className="highlight-index">{index + 1}</span>}
                value={copy.highlights[index] ?? ''}
                maxLength={24}
                placeholder={`亮点 ${index + 1}`}
                onChange={(event) => {
                  const next = [...copy.highlights]
                  next[index] = event.target.value
                  setCopy({ highlights: trimHighlights(next) })
                }}
              />
            ))}
          </div>
        </Field>
      </Section>
    </div>
  )
}

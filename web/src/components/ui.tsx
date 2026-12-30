import type { ReactNode } from 'react'

/** 左侧面板里的一组表单项；step 是工单工序编号，如 "01" */
export function Section({
  title,
  hint,
  step,
  children,
}: {
  title: string
  hint?: string
  step?: string
  children: ReactNode
}) {
  return (
    <section className="section">
      <div className="section-head">
        <h3>
          {step && <span className="section-index">{step}</span>}
          {title}
        </h3>
        {hint && <span className="section-hint">{hint}</span>}
      </div>
      {children}
    </section>
  )
}

/** 一个带标题的输入项 */
export function Field({
  label,
  trailing,
  children,
}: {
  label: string
  trailing?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="field">
      <div className="field-label">
        <span>{label}</span>
        {trailing}
      </div>
      {children}
    </div>
  )
}

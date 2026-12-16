import type { ReactNode } from 'react'

/** 左侧面板里的一组表单项 */
export function Section({
  title,
  hint,
  children,
}: {
  title: string
  hint?: string
  children: ReactNode
}) {
  return (
    <section className="section">
      <div className="section-head">
        <h3>{title}</h3>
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

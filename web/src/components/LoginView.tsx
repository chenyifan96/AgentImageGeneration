import {
  ClockCircleOutlined,
  DownloadOutlined,
  EditOutlined,
  ScissorOutlined,
} from '@ant-design/icons'
import { Alert, Button, Input } from 'antd'
import { useState } from 'react'
import { api, setToken } from '../api'

interface Props {
  /** 登录/注册成功，带上用户名进入主界面 */
  onSuccess: (username: string) => void
}

/** 用示例数据仿一张缩小版海报，展示这个工具的产出物 */
function ShowcasePoster() {
  return (
    <div className="showcase-mount">
      <div className="showcase-poster">
        <span className="sp-badge">直播预告</span>
        <p className="sp-title">
          运营用智能体
          <br />
          自动出图不求人
        </p>
        <p className="sp-sub">学会搭建填信息即可自动生成海报的网页工具，从此不再等设计师</p>
        <div className="sp-time">
          <ClockCircleOutlined />
          <span>
            <small>直播时间</small>
            1月1日 周五 20:00
          </span>
        </div>
        <div className="sp-points">
          <span className="sp-point-title">课程亮点</span>
          <p>搭建自动生成海报的网页工具</p>
          <p>实现文案生成与图片去背景</p>
          <p>完成模板合成并一键导出</p>
        </div>
        <div className="sp-footer">
          <span className="sp-qr">
            <span />
            二维码
          </span>
          <span className="sp-lecturer">
            <small>扫码预约的</small>
            李明
            <small>效率工具专家</small>
          </span>
        </div>
      </div>
      <span className="showcase-spec">1080 × 1920 · PNG</span>
    </div>
  )
}

/** 三步功能说明，配凸起图标 */
const FEATURES = [
  { icon: <EditOutlined />, title: 'AI 生成文案', desc: '只根据你填的课程信息改写，可预览再采用' },
  { icon: <ScissorOutlined />, title: '照片自动去背景', desc: '讲师照片上传即处理，可随时切回原图' },
  { icon: <DownloadOutlined />, title: '一键导出', desc: '1080 × 1920 高清 PNG，浏览器本地完成' },
]

/** 登录与注册共用一张卡片，两个表单来回切 */
export function LoginView({ onSuccess }: Props) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  function switchMode(next: 'login' | 'register') {
    setMode(next)
    setError(null)
  }

  async function submit() {
    setError(null)
    if (!username.trim() || !password) {
      setError('请填写用户名和密码')
      return
    }
    if (mode === 'register' && password !== confirm) {
      setError('两次输入的密码不一样')
      return
    }
    setBusy(true)
    try {
      const session =
        mode === 'login'
          ? await api.login(username.trim(), password)
          : await api.register(username.trim(), password)
      setToken(session.token)
      onSuccess(session.username)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '操作失败，请重试')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-page">
      <div className="login-showcase">
        <ShowcasePoster />
        <div className="showcase-feats">
          {FEATURES.map((feat) => (
            <div className="feat" key={feat.title}>
              <span className="feat-icon">{feat.icon}</span>
              <span className="feat-text">
                <b>{feat.title}</b>
                <span>{feat.desc}</span>
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="login-card">
        <div className="login-brand">
          <img src="/favicon.svg" alt="" />
          <div>
            <h1 className="login-title">直播预告图生成器</h1>
            <p className="login-subtitle">{mode === 'login' ? '登录后开始制作预告图' : '注册一个新账号'}</p>
          </div>
        </div>

        {error && (
          <Alert className="login-error" type="error" showIcon title={error} closable onClose={() => setError(null)} />
        )}

        <form
          className="login-form"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <label className="login-field">
            <span className="login-label">用户名</span>
            <Input
              value={username}
              maxLength={20}
              placeholder="2–20 位，可用中文、字母、数字"
              onChange={(event) => setUsername(event.target.value)}
            />
          </label>
          <label className="login-field">
            <span className="login-label">密码</span>
            <Input.Password
              value={password}
              maxLength={72}
              placeholder={mode === 'register' ? '至少 6 位' : '输入密码'}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          {mode === 'register' && (
            <label className="login-field">
              <span className="login-label">确认密码</span>
              <Input.Password
                value={confirm}
                maxLength={72}
                placeholder="再输入一遍密码"
                onChange={(event) => setConfirm(event.target.value)}
              />
            </label>
          )}
          <Button type="primary" htmlType="submit" block loading={busy}>
            {mode === 'login' ? '登录' : '注册并进入'}
          </Button>
        </form>

        <div className="login-switch">
          {mode === 'login' ? (
            <>
              还没有账号？
              <Button type="link" size="small" onClick={() => switchMode('register')}>
                注册一个
              </Button>
            </>
          ) : (
            <>
              已经有账号？
              <Button type="link" size="small" onClick={() => switchMode('login')}>
                去登录
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

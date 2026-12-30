import '@fontsource-variable/noto-sans-sc'
import 'antd/dist/reset.css'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

dayjs.locale('zh-cn')

// 风格规范：StyleKit 新拟物派 https://www.stylekit.top/api/design/neumorphism/design.md
// 全站同色基底，层次只靠左上白高光 + 右下灰暗影；紫色是唯一饱和色
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ConfigProvider
      locale={zhCN}
      theme={{
        token: {
          colorBgBase: '#e0e5ec',
          colorTextBase: '#3d4451',
          // 主行动与选中态：规范里唯一的饱和色
          colorPrimary: '#6d5dfc',
          colorLink: '#6d5dfc',
          colorInfo: '#8a94a3',
          // 规范把“警示与删除”都归到珊瑚色
          colorWarning: '#ff6b6b',
          colorError: '#ff6b6b',
          colorSuccess: '#4ecdc4',
          // 新拟物不允许边框，深度全部交给阴影
          colorBorder: 'transparent',
          colorBorderSecondary: 'transparent',
          borderRadius: 16,
          borderRadiusLG: 24,
          fontSize: 14,
        },
        components: {
          Tabs: { itemSelectedColor: '#6d5dfc' },
          Select: { optionSelectedColor: '#ffffff' },
        },
      }}
    >
      <AntdApp>
        <App />
      </AntdApp>
    </ConfigProvider>
  </React.StrictMode>,
)

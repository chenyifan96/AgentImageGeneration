# 直播预告图生成器

给运营用的网页小工具：填写课程信息 → AI 生成文案 → 上传 Logo、讲师照片、二维码（照片自动去背景）→ 选背景 → 在画布上预览微调 → 下载 1080 × 1920 的 PNG。

AI 能力全部调用阿里云百炼（通义千问）的云端接口，本机不需要安装或下载任何模型。

## 快速开始

环境要求：

- Python 3.10 – 3.13（已在 3.12 上验证）
- Node.js 20.19 以上或 22.12 以上（只在首次构建前端和开发时需要）
- 阿里云百炼 API Key

```bash
# 1. 配置密钥：环境变量或 .env 二选一
export DASHSCOPE_TOKEN_PLAN_API_KEY=sk-xxx      # 或者：cp .env.example .env 后填写

# 2. 首次运行（自动安装依赖并构建前端）
./start.sh
```

打开 <http://127.0.0.1:8000>。之后每次启动只需在项目根目录执行 `python main.py`（用 PyCharm 的话，把解释器选为项目里的 `.venv`，直接运行 `main.py`）。

当前这台机器上依赖和前端都已就绪，可以直接启动。

## 使用流程

1. **文案**：填写课程信息，点“AI 生成文案”，在弹窗里预览、修改，点“采用”写回表单；也可以完全手填。直播时间用日期选择器选，海报会自动排成“12月18日 周五 20:00”。
2. **素材**：上传 Logo、讲师照片、二维码。照片上传后自动去背景（约 10–20 秒），完成后可以用开关在“去背景 / 原图”之间切换。Logo 和二维码会被这台电脑的浏览器记住，下次打开直接带上；用过的讲师照片也留在“最近用过的照片”里，再点一下就能复用，不用重新处理。
3. **背景**：选一套内置的纯色渐变，或点一个风格让 AI 生成背景（约 10 秒）。同一风格只生成一次，之后直接复用；不满意可以“换一张”。
4. **下载**：在画布上拖动 Logo 和照片调整位置，拖四角等比缩放，双击恢复默认位置。点“下载 PNG”得到 1080 × 1920 的成图。

内容为空时，画布上会用浅色提示文字和虚线框标出缺什么；这些提示不会出现在下载的成图里。

## 配置

所有配置都可以用环境变量，或写进项目根目录的 `.env`（参考 `.env.example`）。环境变量优先于 `.env`。

| 变量 | 默认值 | 说明 |
|---|---|---|
| `DASHSCOPE_TOKEN_PLAN_API_KEY` | 无 | 百炼 API Key。也兼容旧名字 `DASHSCOPE_API_KEY` |
| `QWEN_BASE_URL` | `https://token-plan.maas.qianwenaiapi.com` | 模型服务地址 |
| `QWEN_TEXT_MODEL` | `qwen3.8-max` | 文案模型 |
| `QWEN_IMAGE_MODEL` | `qwen-image-3.0-pro` | 图像模型，负责 AI 背景和照片去背景 |
| `APP_HOST` | `127.0.0.1` | 监听地址。要让内网同事访问，改成 `0.0.0.0` |
| `APP_PORT` | `8000` | 端口 |

关于图像模型：原计划用的是标准版 `qwen-image-3.0`，但当前这个服务地址上没有它（调用会报模型不存在），可用的是同系列的 `qwen-image-3.0-pro`，所以默认值设成了 pro。如果以后地址上有了标准版，改 `QWEN_IMAGE_MODEL` 即可。

## 费用与限流

按官方目录价（北京地域，Token Plan 套餐以实际计费为准）估算：

| 操作 | 耗时 | 单价 |
|---|---|---|
| AI 文案 | 约 2 秒 | 几千 tokens，约几分钱 |
| AI 背景 | 约 10 秒 | 约 0.25 元 / 张，同风格只生成一次 |
| 照片去背景 | 约 10–15 秒 | 约 0.27 元 / 张，同一张照片只处理一次 |

图像模型每分钟限 5 次调用，连续快速点击时可能会提示稍后再试。

## 项目结构

```
main.py                 启动入口（PyCharm 里直接运行它）
start.sh                一键启动：自动装依赖、构建前端
app/                    后端（FastAPI）
  api.py                接口：/api/copy、/api/background/*、/api/matte、/api/health
  config.py             配置
  services/
    qwen.py             百炼接口封装与错误翻译
    copywriting.py      AI 文案
    backgrounds.py      AI 背景与缓存
    matting.py          照片去背景
web/                    前端（React + Vite + Fabric.js + Ant Design）
  src/poster/           画布渲染：模板版面、配色、渲染器
  src/components/       左侧三个面板、AI 文案弹窗、画布区
data/backgrounds/       已生成的 AI 背景缓存（自动创建）
docs/feature-plan.md    功能规划
```

## 开发

```bash
# 后端跑在 8000，前端由 Vite 开发服务器提供并代理 /api，支持热更新
python main.py
cd web && npm run dev      # 打开 http://localhost:5173
```

改了前端代码后，要让 `python main.py` 托管的页面（8000 端口）生效，需要重新构建：`cd web && npm run build`。

### 两个接口的接入方式

- **文案**走 OpenAI 兼容的对话接口 `{QWEN_BASE_URL}/compatible-mode/v1/chat/completions`，用 JSON 输出模式拿结构化结果。
- **图像生成与编辑**走 DashScope 原生接口 `{QWEN_BASE_URL}/api/v1/services/aigc/multimodal-generation/generation`。OpenAI 兼容的 `images/generations` 在这个地址上对图像模型会报错，不要用。

### 照片去背景的实现

图像模型不直接输出透明通道，所以分两步：先让它把照片背景换成纯绿色、人物保持不变；再根据每个像素“离纯绿有多远”算出透明度。这一步只是颜色计算，没有本地模型。

## 已知限制

- 只有一套模板，尺寸固定 1080 × 1920。
- 去背景时人物由图像模型重新绘制，五官、衣着不变，但皮肤质感、发丝等细节可能与原照片略有差异。讲师穿纯绿色衣服时会被误当成背景，遇到这种情况请关闭“去背景”用原图。
- 不支持 iPhone 的 HEIC 照片，请先转成 JPG 或 PNG。
- 没有登录。Logo、二维码和最近的照片只存在当前浏览器的本地存储里，清除浏览器数据后会丢失。
- 目前只在 Chrome 上做过完整测试，Safari 和 Firefox 未验证。

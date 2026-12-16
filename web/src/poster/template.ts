/**
 * 默认模板的版面：1080 × 1920 竖版。所有坐标的单位都是海报像素。
 *
 *   Logo
 *   [直播预告]
 *   主标题
 *   副标题
 *   ┌ 直播时间 ──────────┐
 *   ▏课程亮点
 *   ① ……                  ┌──────┐
 *   ② ……                   讲师   │
 *   ③ ……                   照片   │
 *   [二维码] 扫码预约       │      │
 *            讲师姓名       └──────┘
 *            讲师头衔
 */
export const POSTER_WIDTH = 1080
export const POSTER_HEIGHT = 1920

const MARGIN = 72
const CONTENT_WIDTH = POSTER_WIDTH - MARGIN * 2

export const LAYOUT = {
  logo: { left: MARGIN, top: 60, maxWidth: 440, maxHeight: 110, chipPadding: 22 },

  tag: { left: MARGIN, top: 226, height: 64, fontSize: 34, padX: 30, text: '直播预告' },

  // 最多两行
  title: {
    left: MARGIN,
    top: 330,
    width: CONTENT_WIDTH,
    fontSize: 112,
    lineHeight: 1.22,
    minFontSize: 64,
  },
  // 最多两行
  subtitle: {
    left: MARGIN,
    top: 640,
    width: CONTENT_WIDTH,
    fontSize: 40,
    lineHeight: 1.5,
    minFontSize: 28,
  },

  timeCard: { left: MARGIN, top: 796, width: CONTENT_WIDTH, height: 148, radius: 28 },
  time: { text: '直播时间', labelSize: 28, fontSize: 58, textLeft: 128, labelTop: 22, valueTop: 62 },

  section: { left: MARGIN, top: 990, text: '课程亮点', fontSize: 40, barWidth: 8, barHeight: 40 },

  // 每条最多两行
  item: {
    top: 1072,
    badgeSize: 52,
    textLeft: MARGIN + 84,
    width: 396,
    fontSize: 38,
    lineHeight: 1.4,
    minFontSize: 28,
    gap: 26,
    minRows: 3,
  },

  qrCard: { left: MARGIN, top: 1620, size: 240, radius: 28, inset: 20 },
  qrLabel: { left: MARGIN + 272, top: 1636, width: 220, fontSize: 32, text: '扫码预约' },
  // 一行
  name: {
    left: MARGIN + 272,
    top: 1698,
    width: 220,
    fontSize: 54,
    lineHeight: 1.3,
    minFontSize: 34,
    placeholder: '讲师姓名',
  },
  // 最多两行
  lecturerTitle: {
    left: MARGIN + 272,
    top: 1776,
    width: 220,
    fontSize: 32,
    lineHeight: 1.35,
    minFontSize: 22,
    placeholder: '讲师头衔',
  },

  photo: { right: POSTER_WIDTH - MARGIN - 12, bottom: POSTER_HEIGHT, maxWidth: 432, maxHeight: 920 },
}

/** 导出时的文件名里不能出现的字符 */
export function safeFileName(text: string): string {
  return text.replace(/[\\/:*?"<>|\r\n]+/g, ' ').trim()
}

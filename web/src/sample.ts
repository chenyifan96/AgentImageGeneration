import type { PosterState } from './types'

export const emptyState: PosterState = {
  info: {
    courseTitle: '',
    courseContent: '',
    lecturerName: '',
    lecturerTitle: '',
    lecturerBio: '',
    extraRequest: '',
  },
  copy: { headline: '', subtitle: '', highlights: [] },
  startTime: null,
  themeId: 'biz-blue',
  aiBackground: null,
  logo: null,
  logoChip: false,
  photo: null,
  qr: null,
}

/** “填入示例”用的内容，让第一次打开就能看到完整效果 */
export const sampleContent = {
  info: {
    courseTitle: 'AI 工具实操课：运营人如何用智能体自动出图',
    courseContent:
      '很多运营每周都要花大量时间重复做海报、改文案、处理图片。本场直播演示如何搭建一个“填信息即可自动生成海报”的网页工具，包括文案自动生成、图片自动去背景、模板合成与导出。',
    lecturerName: '李明',
    lecturerTitle: '效率工具专家',
    lecturerBio: '十年互联网运营经验，主导过多个内容中台项目',
    extraRequest: '',
  },
  copy: {
    headline: '运营用智能体自动出图不求人',
    subtitle: '学会搭建填信息即可自动生成海报的网页工具，从此不再等设计师',
    highlights: ['搭建自动生成海报的网页工具', '实现文案生成与图片去背景', '完成模板合成并一键导出'],
  },
}

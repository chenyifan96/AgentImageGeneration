/** 用户填写的课程信息，是 AI 文案的输入 */
export interface CourseInfo {
  courseTitle: string
  courseContent: string
  lecturerName: string
  lecturerTitle: string
  lecturerBio: string
  extraRequest: string
}

/** 显示在海报上的文案 */
export interface PosterCopy {
  headline: string
  subtitle: string
  highlights: string[]
}

/** 一张已读取并压缩好的图片 */
export interface StoredImage {
  /** data URL */
  src: string
  width: number
  height: number
}

/** 可拖动图片在画布上的位置与缩放；为 null 表示使用模板默认位置 */
export interface Transform {
  left: number
  top: number
  /** 相对图片自身像素尺寸的缩放比例 */
  scale: number
}

export type MattingStatus = 'ready' | 'matting' | 'failed'

export interface PhotoSlot {
  original: StoredImage
  cutout: StoredImage | null
  useCutout: boolean
  /** 原图内容的哈希，用来缓存抠图结果 */
  hash: string
  status: MattingStatus
  error?: string
  transform: Transform | null
}

export interface AiBackground {
  styleId: string
  /** 背景图片的 data URL */
  src: string
}

export interface PosterState {
  info: CourseInfo
  copy: PosterCopy
  /** ISO 字符串 */
  startTime: string | null
  /** 内置配色方案，决定文字和强调色 */
  themeId: string
  /** 选用了 AI 背景时非空，覆盖内置的渐变背景 */
  aiBackground: AiBackground | null
  logo: (StoredImage & { transform: Transform | null }) | null
  /** 是否在 Logo 下面垫一块白色圆角底板 */
  logoChip: boolean
  photo: PhotoSlot | null
  qr: StoredImage | null
}

export interface Health {
  status: string
  aiEnabled: boolean
  textModel: string
  imageModel: string
  /** 服务端的背景缓存位置：disk（内存 + 磁盘）或 memory（仅内存） */
  backgroundCache: string
  /** 账号体系是否启用：false 时前端不展示登录页 */
  authEnabled?: boolean
}

export interface AuthSession {
  token: string
  username: string
}

export interface BackgroundStyle {
  id: string
  name: string
  accent: string
}

export interface BackgroundStyles {
  available: boolean
  styles: BackgroundStyle[]
}

export interface BackgroundResult {
  /** JPEG 图片的 data URL */
  image: string
  /** true 表示这次是新生成的，false 表示服务端直接返回了已有的 */
  generated: boolean
}

/** 浏览器里记住的一张用过的讲师照片 */
export interface PhotoRecord {
  /** 原图内容的哈希 */
  hash: string
  original: StoredImage
  cutout: StoredImage | null
  savedAt: number
}

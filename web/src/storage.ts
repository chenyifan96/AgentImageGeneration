/**
 * 浏览器本地存储（IndexedDB）。第一版没有账号体系，素材只记在当前这台电脑的浏览器里。
 * 存储不可用（隐私模式、空间不足）时静默跳过，不影响当前这次使用。
 */
import { createStore, del, get, keys, set, type UseStore } from 'idb-keyval'
import type { PhotoRecord } from './types'

const PHOTO_PREFIX = 'photo:'
const MAX_RECENT_PHOTOS = 8

let store: UseStore | null = null

function db(): UseStore {
  store ??= createStore('live-poster-generator', 'kv')
  return store
}

export const STORAGE_KEYS = {
  logo: 'logo',
  qr: 'qr',
  logoChip: 'logoChip',
} as const

export async function loadStored<T>(key: string): Promise<T | undefined> {
  try {
    return await get<T>(key, db())
  } catch {
    return undefined
  }
}

export async function saveStored(key: string, value: unknown): Promise<void> {
  try {
    await set(key, value, db())
  } catch {
    // 存不下就算了：素材记忆只是便利功能
  }
}

export async function removeStored(key: string): Promise<void> {
  try {
    await del(key, db())
  } catch {
    // 忽略
  }
}

async function listPhotoEntries(): Promise<{ key: string; record: PhotoRecord }[]> {
  const all = await keys(db())
  const photoKeys = all.filter(
    (key): key is string => typeof key === 'string' && key.startsWith(PHOTO_PREFIX),
  )
  const entries = await Promise.all(
    photoKeys.map(async (key) => ({ key, record: await get<PhotoRecord>(key, db()) })),
  )
  return entries
    .filter((entry): entry is { key: string; record: PhotoRecord } => !!entry.record)
    .sort((a, b) => b.record.savedAt - a.record.savedAt)
}

/** 最近用过的讲师照片，按使用时间倒序 */
export async function listRecentPhotos(): Promise<PhotoRecord[]> {
  try {
    return (await listPhotoEntries()).map((entry) => entry.record)
  } catch {
    return []
  }
}

/** 记住一张用过的照片，并只保留最近几张 */
export async function saveRecentPhoto(hash: string, record: PhotoRecord): Promise<void> {
  try {
    await set(`${PHOTO_PREFIX}${hash}`, record, db())
    const entries = await listPhotoEntries()
    for (const old of entries.slice(MAX_RECENT_PHOTOS)) {
      await del(old.key, db())
    }
  } catch {
    // 忽略
  }
}

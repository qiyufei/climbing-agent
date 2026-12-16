import type { FeedItem } from '../core/domain/schema'
import type {
  BffChatResponse,
  BffClient,
  BffFeedResponse,
  BffLinkResponse,
  BffSearchRequest,
  BffSearchResponse,
} from './bffTypes'

export function localFeed(date: string, reason?: string): BffFeedResponse {
  const queries = ['V2 抱石 攀岩 教学', 'V2 攀岩 线路', '攀岩 V2 训练 技巧']
  const items: FeedItem[] = queries.map((query, index) => ({
    id: `local_feed_${date}_${index}`,
    title: `Bilibili 搜索：${query}`,
    url: `https://search.bilibili.com/all?keyword=${encodeURIComponent(query)}`,
    description: '本地演示条目：点击打开 Bilibili 搜索公开视频；配置后端后可获取每日真实视频列表。',
    source: 'bilibili-search',
    tags: ['V2', '攀岩', '演示'],
    isFallback: true,
  }))
  return {
    ok: true,
    date,
    items,
    fetchedAt: new Date().toISOString(),
    isFallback: true,
    message: reason ?? '本地演示数据（未连接后端）。',
  }
}

export class LocalBffClient implements BffClient {
  readonly mode = 'local' as const

  async search(_request: BffSearchRequest): Promise<BffSearchResponse> {
    return {
      ok: false,
      results: [],
      error: 'bff_not_configured',
      message: '未配置后端 BFF 地址，本次未执行联网搜索。',
    }
  }

  async extractLink(url: string): Promise<BffLinkResponse> {
    return {
      ok: true,
      url,
      needsPaste: true,
      reason: '当前未连接后端，无法自动解析链接，请粘贴分享文案或字幕。',
    }
  }

  async getV2Feed(date: string): Promise<BffFeedResponse> {
    return localFeed(date)
  }

  async chatProxy(): Promise<BffChatResponse> {
    throw new Error('未配置后端 BFF 地址，无法代理模型请求。请到设置页填写后端地址，或使用本地模型配置。')
  }
}

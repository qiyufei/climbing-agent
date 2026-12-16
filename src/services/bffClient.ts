import Taro from '@tarojs/taro'
import type { Settings } from '../core/domain/schema'
import { LocalBffClient, localFeed } from './localBffClient'
import type {
  BffChatResponse,
  BffClient,
  BffFeedResponse,
  BffLinkResponse,
  BffSearchRequest,
  BffSearchResponse,
} from './bffTypes'

export * from './bffTypes'
export { LocalBffClient } from './localBffClient'

const DEVICE_ID_KEY = 'climb.device.id'

function deviceId(): string {
  try {
    const cached = Taro.getStorageSync(DEVICE_ID_KEY)
    if (typeof cached === 'string' && cached) return cached
    const id = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
    Taro.setStorageSync(DEVICE_ID_KEY, id)
    return id
  } catch {
    return 'dev_local'
  }
}

export class HttpBffClient implements BffClient {
  readonly mode = 'http' as const

  constructor(private readonly baseUrl: string) {}

  private async request<T>(
    path: string,
    method: 'GET' | 'POST',
    data?: unknown,
    timeout = 20000,
  ): Promise<T> {
    try {
      const response = await Taro.request({
        url: `${this.baseUrl.replace(/\/+$/, '')}${path}`,
        method,
        data,
        timeout,
        header: {
          'Content-Type': 'application/json',
          'X-Device-Id': deviceId(),
        },
        dataType: 'json',
      })
      if (response.statusCode >= 400) {
        const message =
          (response.data as any)?.message ??
          (response.data as any)?.error ??
          `HTTP ${response.statusCode}`
        throw new Error(message)
      }
      return response.data as T
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('HTTP ')) throw error
      throw new Error(`后端请求失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }

  async search(request: BffSearchRequest): Promise<BffSearchResponse> {
    try {
      const data = await this.request<any>('/api/search', 'POST', request, 15000)
      return {
        ok: Boolean(data?.ok),
        requestId: data?.requestId,
        provider: data?.provider,
        cached: data?.cached,
        costRmb: data?.costRmb,
        results: Array.isArray(data?.results) ? data.results : [],
        error: data?.error,
        message: data?.message,
      }
    } catch (error) {
      return {
        ok: false,
        results: [],
        error: 'network_error',
        message: error instanceof Error ? error.message : String(error),
      }
    }
  }

  async extractLink(url: string): Promise<BffLinkResponse> {
    try {
      const data = await this.request<any>('/api/link/extract', 'POST', { url }, 20000)
      return {
        ok: Boolean(data?.ok),
        url: data?.url ?? url,
        platform: data?.platform,
        title: data?.title,
        author: data?.author,
        content: data?.content,
        cover: data?.cover,
        needsPaste: Boolean(data?.needsPaste),
        reason: data?.reason,
        error: data?.error,
      }
    } catch (error) {
      return {
        ok: true,
        url,
        needsPaste: true,
        reason: `链接解析失败（${error instanceof Error ? error.message : String(error)}），请粘贴分享文案或字幕。`,
      }
    }
  }

  async getV2Feed(date: string): Promise<BffFeedResponse> {
    try {
      const data = await this.request<any>(
        `/api/feed/v2-videos?date=${encodeURIComponent(date)}`,
        'GET',
        undefined,
        15000,
      )
      return {
        ok: Boolean(data?.ok),
        date: data?.date ?? date,
        items: Array.isArray(data?.items) ? data.items : [],
        fetchedAt: data?.fetchedAt,
        isFallback: Boolean(data?.isFallback),
        error: data?.error,
        message: data?.message,
      }
    } catch (error) {
      return localFeed(date, error instanceof Error ? error.message : String(error))
    }
  }

  async chatProxy(payload: unknown, timeoutMs = 60000): Promise<BffChatResponse> {
    // 模型代理直接透传上游状态码与 JSON，需要保留 statusCode 供 OpenAiCompatibleProvider 判断错误
    try {
      const response = await Taro.request({
        url: `${this.baseUrl.replace(/\/+$/, '')}/api/llm/chat`,
        method: 'POST',
        data: payload,
        timeout: timeoutMs,
        header: {
          'Content-Type': 'application/json',
          'X-Device-Id': deviceId(),
        },
        dataType: 'json',
      })
      return {
        statusCode: response.statusCode,
        data: response.data,
      }
    } catch (error) {
      throw new Error(`后端请求失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }
}

export function createBffClient(settings: Pick<Settings, 'bffUrl'>): BffClient {
  const url = settings.bffUrl?.trim()
  if (url) return new HttpBffClient(url)
  return new LocalBffClient()
}

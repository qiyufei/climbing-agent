import type { FeedItem, SearchSource } from '../core/domain/schema'

export type SearchFreshness = 'day' | 'week' | 'month' | 'year'

export interface BffSearchRequest {
  skillId: string
  purpose?: string
  query: string
  freshness?: SearchFreshness
  maxResults?: number
}

export interface BffSearchResponse {
  ok: boolean
  requestId?: string
  provider?: string
  cached?: boolean
  costRmb?: number
  results: SearchSource[]
  error?: string
  message?: string
}

export interface BffLinkResponse {
  ok: boolean
  url: string
  platform?: string
  title?: string
  author?: string
  content?: string
  cover?: string
  needsPaste: boolean
  reason?: string
  error?: string
}

export interface BffFeedResponse {
  ok: boolean
  date: string
  items: FeedItem[]
  fetchedAt?: string
  isFallback?: boolean
  error?: string
  message?: string
}

export interface BffChatResponse {
  statusCode: number
  data: unknown
}

export interface BffClient {
  readonly mode: 'http' | 'local'
  search(request: BffSearchRequest): Promise<BffSearchResponse>
  extractLink(url: string): Promise<BffLinkResponse>
  getV2Feed(date: string): Promise<BffFeedResponse>
  chatProxy(payload: unknown, timeoutMs?: number): Promise<BffChatResponse>
}

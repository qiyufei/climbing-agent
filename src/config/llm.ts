import { DEFAULT_LLM } from '../core/constants'

/**
 * 构建时注入的默认 LLM 配置。
 * 真 Key 不要提交；优先让用户在设置页填写。
 */
export const BUILD_LLM_CONFIG = {
  baseURL: process.env.TARO_APP_LLM_BASE_URL || DEFAULT_LLM.baseURL,
  model: process.env.TARO_APP_LLM_MODEL || DEFAULT_LLM.model,
  apiKey: process.env.TARO_APP_LLM_API_KEY || '',
  proxyUrl: process.env.TARO_APP_LLM_PROXY_URL || '',
  temperature: DEFAULT_LLM.temperature,
}

/** 构建时注入的后端 BFF 地址；为空时使用 LocalBffClient 兜底 */
export const BUILD_BFF_URL = process.env.TARO_APP_BFF_URL || ''

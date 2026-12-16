import Taro from '@tarojs/taro'
import type { LlmTransport, LlmTransportRequest, LlmTransportResponse } from './types'
import { LlmError } from './types'

export class TaroTransport implements LlmTransport {
  async post(request: LlmTransportRequest): Promise<LlmTransportResponse> {
    try {
      const response = await Taro.request({
        url: request.url,
        method: 'POST',
        header: request.headers,
        data: request.body,
        timeout: request.timeoutMs,
        dataType: 'json',
      })
      return {
        statusCode: response.statusCode,
        data: response.data,
      }
    } catch (error: any) {
      const message = String(error?.errMsg ?? error?.message ?? error)
      throw new LlmError(
        `网络请求失败：${message}。请检查网络、域名白名单或代理配置。`,
        'network_error',
        true,
      )
    }
  }
}


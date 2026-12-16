import type { BffClient } from '../services/bffTypes'
import type { LlmTransport, LlmTransportRequest, LlmTransportResponse } from './types'
import { LlmError } from './types'

/**
 * 通过 Go BFF 的 /api/llm/chat 代理模型请求：
 * 客户端不持有 LLM API Key，请求体与 OpenAI 兼容接口保持一致。
 */
export class BffLlmTransport implements LlmTransport {
  constructor(private readonly bff: BffClient) {}

  async post(request: LlmTransportRequest): Promise<LlmTransportResponse> {
    try {
      const response = await this.bff.chatProxy(request.body, request.timeoutMs)
      return {
        statusCode: response.statusCode,
        data: response.data,
      }
    } catch (error: any) {
      throw new LlmError(
        `后端模型代理请求失败：${String(error?.message ?? error)}。请检查后端 BFF 是否启动、地址与网络。`,
        'network_error',
        true,
      )
    }
  }
}

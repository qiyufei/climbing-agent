import type {
  LlmConfig,
  LlmMessage,
  LlmResponse,
  LlmToolCall,
  LlmTransport,
  ToolDefinition,
} from './types'
import { LlmError } from './types'

export interface ProviderOptions {
  maxRetries?: number
  retryDelayMs?: number
  timeoutMs?: number
  maxTokens?: number
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function chatCompletionsUrl(config: LlmConfig): string {
  if (config.proxyUrl?.trim()) return config.proxyUrl.trim()
  const base = config.baseURL.trim().replace(/\/+$/, '')
  if (base.endsWith('/chat/completions')) return base
  return `${base}/chat/completions`
}

function normalizeToolCalls(raw: any): LlmToolCall[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((item) => item?.type === 'function' && item?.function?.name)
    .map((item, index) => ({
      id: String(item.id ?? `call_${index}`),
      type: 'function' as const,
      function: {
        name: String(item.function.name),
        arguments:
          typeof item.function.arguments === 'string'
            ? item.function.arguments
            : JSON.stringify(item.function.arguments ?? {}),
      },
    }))
}

export class OpenAiCompatibleProvider {
  private readonly maxRetries: number
  private readonly retryDelayMs: number
  private readonly timeoutMs: number
  private readonly maxTokens: number

  constructor(
    private readonly config: LlmConfig,
    private readonly transport: LlmTransport,
    options: ProviderOptions = {},
  ) {
    this.maxRetries = options.maxRetries ?? 2
    this.retryDelayMs = options.retryDelayMs ?? 800
    this.timeoutMs = options.timeoutMs ?? 60_000
    this.maxTokens = options.maxTokens ?? 1200
  }

  private assertConfigured(): void {
    if (!this.config.apiKey.trim() && !this.config.proxyUrl?.trim()) {
      throw new LlmError(
        '尚未配置模型密钥。请到「设置」页填写密钥，或使用应用内演示数据体验离线功能。',
        'missing_api_key',
        false,
      )
    }
  }

  async chat(messages: LlmMessage[], tools: ToolDefinition[] = []): Promise<LlmResponse> {
    this.assertConfigured()
    const url = chatCompletionsUrl(this.config)
    const body: Record<string, unknown> = {
      model: this.config.model,
      messages,
      temperature: this.config.temperature,
      max_tokens: this.maxTokens,
      stream: false,
    }
    if (tools.length > 0) {
      body.tools = tools
      body.tool_choice = 'auto'
    }
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    }
    if (this.config.apiKey.trim()) {
      headers.Authorization = `Bearer ${this.config.apiKey.trim()}`
    }

    let lastError: LlmError | undefined
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        const response = await this.transport.post({
          url,
          headers,
          body,
          timeoutMs: this.timeoutMs,
        })
        if (response.statusCode >= 400) {
          const detail =
            response.data?.error?.message ??
            response.data?.message ??
            `HTTP ${response.statusCode}`
          const retryable = response.statusCode === 429 || response.statusCode >= 500
          throw new LlmError(
            `模型服务返回错误（${response.statusCode}）：${detail}`,
            'http_error',
            retryable,
            response.statusCode,
          )
        }
        const message = response.data?.choices?.[0]?.message
        if (!message) {
          throw new LlmError('模型返回为空或格式不正确，请重试。', 'bad_response', true)
        }
        const usage = response.data?.usage
        return {
          content: typeof message.content === 'string' ? message.content : null,
          toolCalls: normalizeToolCalls(message.tool_calls),
          usage: usage
            ? {
                promptTokens: usage.prompt_tokens,
                completionTokens: usage.completion_tokens,
                totalTokens: usage.total_tokens,
              }
            : undefined,
        }
      } catch (error) {
        const llmError =
          error instanceof LlmError
            ? error
            : new LlmError(`模型调用失败：${String(error)}`, 'unknown', true)
        lastError = llmError
        if (!llmError.retryable || attempt >= this.maxRetries) break
        await delay(this.retryDelayMs * Math.pow(2, attempt))
      }
    }
    throw lastError ?? new LlmError('模型调用失败。', 'unknown')
  }

  async testConnection(): Promise<{ ok: boolean; message: string }> {
    try {
      const response = await this.chat(
        [
          {
            role: 'user',
            content: '请只回复「连接成功」四个字。',
          },
        ],
        [],
      )
      return { ok: true, message: response.content?.slice(0, 40) || '连接成功' }
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : String(error),
      }
    }
  }
}

export function createProvider(
  config: LlmConfig,
  transport: LlmTransport,
  options?: ProviderOptions,
): OpenAiCompatibleProvider {
  return new OpenAiCompatibleProvider(config, transport, options)
}

export type LlmRole = 'system' | 'user' | 'assistant' | 'tool'

export interface LlmToolCall {
  id: string
  type: 'function'
  function: {
    name: string
    arguments: string
  }
}

export interface LlmMessage {
  role: LlmRole
  content?: string | null
  name?: string
  tool_calls?: LlmToolCall[]
  tool_call_id?: string
}

export interface ToolDefinition {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: Record<string, unknown>
  }
}

export interface LlmConfig {
  baseURL: string
  model: string
  apiKey: string
  proxyUrl?: string
  temperature: number
}

export interface LlmResponse {
  content: string | null
  toolCalls: LlmToolCall[]
  usage?: {
    promptTokens?: number
    completionTokens?: number
    totalTokens?: number
  }
}

export interface LlmTransportRequest {
  url: string
  headers: Record<string, string>
  body: unknown
  timeoutMs: number
}

export interface LlmTransportResponse {
  statusCode: number
  data: any
}

export interface LlmTransport {
  post(request: LlmTransportRequest): Promise<LlmTransportResponse>
}

export interface ChatProvider {
  chat(messages: LlmMessage[], tools?: ToolDefinition[]): Promise<LlmResponse>
}

export class LlmError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly retryable = false,
    public readonly status?: number,
  ) {
    super(message)
    this.name = 'LlmError'
  }
}

export interface ToolExecutionResult<T = unknown> {
  ok: boolean
  data?: T
  error?: string
  /** 给 UI 的简短摘要 */
  display?: string
  proposalId?: string
}

export interface AgentProgressEvent {
  step: number
  tool?: string
  label?: string
  status: 'thinking' | 'tool_running' | 'tool_ok' | 'tool_error' | 'done'
  detail?: string
}

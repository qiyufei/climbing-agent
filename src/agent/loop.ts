import type { ChatMessage, ToolTrace } from '../core/domain/schema'
import { executeTool, TOOL_DEFINITIONS, toolLabel, type ToolContext } from './tools'
import type {
  AgentProgressEvent,
  ChatProvider,
  LlmMessage,
  ToolExecutionResult,
} from './types'
import { buildAgentHistory } from './prompt'

export interface RunAgentOptions {
  systemPrompt: string
  history: ChatMessage[]
  userMessage: string
  provider: ChatProvider
  toolContext: ToolContext
  maxSteps?: number
  onProgress?: (event: AgentProgressEvent) => void
}

export interface RunAgentResult {
  content: string
  toolTrace: ToolTrace[]
  proposalIds: string[]
  steps: number
}

function traceFromResult(tool: string, result: ToolExecutionResult): ToolTrace {
  return {
    tool,
    label: toolLabel(tool),
    status: result.ok ? 'ok' : 'error',
    detail: result.ok ? result.display : result.error,
  }
}

export async function runAgent(options: RunAgentOptions): Promise<RunAgentResult> {
  const maxSteps = options.maxSteps ?? 6
  const messages: LlmMessage[] = [
    { role: 'system', content: options.systemPrompt },
    ...buildAgentHistory(options.history),
    { role: 'user', content: options.userMessage },
  ]

  const toolTrace: ToolTrace[] = []
  const proposalIds: string[] = []
  let step = 0

  while (step < maxSteps) {
    step += 1
    options.onProgress?.({ step, status: 'thinking' })

    const response = await options.provider.chat(messages, TOOL_DEFINITIONS)
    const toolCalls = response.toolCalls

    if (toolCalls.length === 0) {
      const content = response.content?.trim() || '我暂时没有形成有效回答，请再试一次。'
      options.onProgress?.({ step, status: 'done', detail: content.slice(0, 80) })
      return { content, toolTrace, proposalIds, steps: step }
    }

    messages.push({
      role: 'assistant',
      content: response.content ?? '',
      tool_calls: toolCalls,
    })

    for (const call of toolCalls) {
      const label = toolLabel(call.function.name)
      options.onProgress?.({
        step,
        tool: call.function.name,
        label,
        status: 'tool_running',
      })

      const result = await executeTool(call.function.name, call.function.arguments, options.toolContext)
      const trace = traceFromResult(call.function.name, result)
      toolTrace.push(trace)
      if (result.proposalId) proposalIds.push(result.proposalId)

      options.onProgress?.({
        step,
        tool: call.function.name,
        label,
        status: result.ok ? 'tool_ok' : 'tool_error',
        detail: trace.detail,
      })

      messages.push({
        role: 'tool',
        tool_call_id: call.id,
        name: call.function.name,
        content: JSON.stringify(result),
      })
    }
  }

  options.onProgress?.({
    step,
    status: 'done',
    detail: '达到工具调用上限',
  })
  return {
    content:
      '我已经查到了需要的数据，但这次没有形成最终回答。你可以再问一次，或直接说「给我建议」，我会基于当前计划给出结论。',
    toolTrace,
    proposalIds,
    steps: step,
  }
}

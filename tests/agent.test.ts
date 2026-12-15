import { describe, expect, it, vi } from 'vitest'
import { generatePlan } from '@/core/plan/generator'
import { DEMO_NOW, demoCheckins, demoProfile } from '@/core/demo/seed'
import { MemoryKeyValueStore } from '@/services/memoryStore'
import { createRepositories } from '@/services/repositories'
import { executeTool, TOOL_DEFINITIONS, type ToolContext } from '@/agent/tools'
import { buildSystemPrompt } from '@/agent/prompt'
import { runAgent } from '@/agent/loop'
import { OpenAiCompatibleProvider, chatCompletionsUrl } from '@/agent/provider'
import type {
  ChatProvider,
  LlmResponse,
  LlmTransport,
  LlmTransportRequest,
} from '@/agent/types'
import { LlmError } from '@/agent/types'

function freshSetup() {
  const repos = createRepositories(new MemoryKeyValueStore())
  const profile = demoProfile()
  repos.profile.save(profile)
  const checkins = demoCheckins()
  const plan = generatePlan(profile, { now: `${checkins[0].weekStart}T08:00:00.000Z` })
  repos.plans.saveVersion(plan, { createdAt: plan.generatedAt, note: 'v1' })
  repos.checkins.upsert(checkins[0])
  repos.checkins.upsert(checkins[1])
  const ctx: ToolContext = {
    repos,
    now: DEMO_NOW,
    settingsModel: 'deepseek-chat',
  }
  return { repos, profile, plan, checkins, ctx }
}

describe('Agent 工具', () => {
  it('工具清单不暴露 commit / rollback / clear', () => {
    const names = TOOL_DEFINITIONS.map((tool) => tool.function.name)
    expect(names).toContain('propose_plan_change')
    expect(names).toContain('evaluate_week')
    expect(names).not.toContain('commit_plan_change')
    expect(names).not.toContain('rollback_plan')
    expect(names).not.toContain('clear_data')
    for (const tool of TOOL_DEFINITIONS) {
      expect(tool.function.parameters).toBeTypeOf('object')
      expect(tool.function.description.length).toBeGreaterThan(5)
    }
  })

  it('查询画像 / 计划 / 动作 / 打卡 / 校验 / 记忆', async () => {
    const { repos, ctx } = freshSetup()

    const profile = await executeTool('get_profile', {}, ctx)
    expect(profile.ok).toBe(true)
    expect((profile.data as any).nickname).toBe('小岩')

    const plan = await executeTool('get_current_plan', {}, ctx)
    expect(plan.ok).toBe(true)
    expect((plan.data as any).version).toBe(1)
    expect((plan.data as any).current.days.length).toBe(3)

    const exercises = await executeTool('search_exercises', { keyword: '悬挂' }, ctx)
    expect(exercises.ok).toBe(true)
    expect((exercises.data as any).items.length).toBeGreaterThan(0)

    const hook = await executeTool('search_exercises', { keyword: '挂脚' }, ctx)
    expect(hook.ok).toBe(true)
    expect((hook.data as any).items.length).toBeGreaterThan(0)

    const unknown = await executeTool('search_exercises', { keyword: '不存在的攀岩词' }, ctx)
    expect(unknown.ok).toBe(true)
    expect((unknown.data as any).matched).toBe(0)
    expect((unknown.data as any).fallbackHint).toContain('不要回答')

    const exercise = await executeTool('get_exercise', { id: 'strength.finger.max_hang' }, ctx)
    expect(exercise.ok).toBe(true)
    expect((exercise.data as any).name).toBe('最大悬挂')

    const checkins = await executeTool('query_checkins', { weeks: 2 }, ctx)
    expect(checkins.ok).toBe(true)
    expect((checkins.data as any).checkins).toHaveLength(2)

    const validation = await executeTool('validate_plan', {}, ctx)
    expect(validation.ok).toBe(true)
    expect((validation.data as any).ok).toBe(true)

    const memory = await executeTool('save_memory', { notes: '肩痛时不想做过顶动作' }, ctx)
    expect(memory.ok).toBe(true)
    expect(repos.memory.get().athlete.notes).toContain('肩痛时不想做过顶动作')
  })

  it('评估周生成决策并持久化，重复调用返回缓存', async () => {
    const { repos, checkins, ctx } = freshSetup()
    const first = await executeTool('evaluate_week', { weekStart: checkins[1].weekStart }, ctx)
    expect(first.ok).toBe(true)
    expect((first.data as any).decision.action).toBe('deload')
    expect(repos.decisions.list()).toHaveLength(1)
    expect(repos.decisions.list()[0].outcome).toBe('proposed')

    const second = await executeTool('evaluate_week', { weekStart: checkins[1].weekStart }, ctx)
    expect((second.data as any).cached).toBe(true)
    expect(repos.decisions.list()).toHaveLength(1)
  })

  it('变更提案不会直接落地，等待用户确认', async () => {
    const { repos, checkins, ctx } = freshSetup()
    const evaluated = await executeTool('evaluate_week', { weekStart: checkins[1].weekStart }, ctx)
    const decisionId = (evaluated.data as any).decision.decisionId

    const proposal = await executeTool('propose_plan_change', { decisionId }, ctx)
    expect(proposal.ok).toBe(true)
    expect((proposal.data as any).requiresConfirmation).toBe(true)
    const pending = repos.proposals.getPending()
    expect(pending?.status).toBe('pending')
    expect(pending?.newPlan.version).toBe(2)
    expect(repos.plans.getCurrent()?.version).toBe(1)
    expect(repos.plans.getVersion(2)).toBeUndefined()
  })

  it('非法工具参数返回中文错误而不是抛异常', async () => {
    const { ctx } = freshSetup()
    const result = await executeTool('get_plan_week', { week: 0 }, ctx)
    expect(result.ok).toBe(false)
    expect(result.error).toContain('参数')
    const unknown = await executeTool('commit_plan_change', {}, ctx)
    expect(unknown.ok).toBe(false)
    expect(unknown.error).toContain('未知工具')
  })
})

describe('Prompt 与 ReAct 循环', () => {
  it('系统提示包含画像、计划、决策规则和工具边界', () => {
    const { repos, profile, plan, checkins } = freshSetup()
    const prompt = buildSystemPrompt({
      profile,
      plan,
      checkins,
      memory: repos.memory.get(),
      decisions: [],
      currentWeek: 2,
      now: DEMO_NOW,
    })
    expect(prompt).toContain('小岩')
    expect(prompt).toContain(`v${plan.version}`)
    expect(prompt).toContain('安全门')
    expect(prompt).toContain('propose_plan_change')
    expect(prompt).toContain('不做医疗诊断')
    expect(prompt).toContain('第 2 周')
    expect(prompt).toContain('动作库是精选集')
    expect(prompt).toContain('不要回答「动作库没有」')
    expect(prompt).toContain('挂脚是什么')
  })

  it('循环执行工具后返回最终中文回答', async () => {
    const { repos, ctx } = freshSetup()
    let calls = 0
    const events: string[] = []
    const provider: ChatProvider = {
      async chat(): Promise<LlmResponse> {
        calls += 1
        if (calls === 1) {
          return {
            content: null,
            toolCalls: [
              {
                id: 'call_1',
                type: 'function',
                function: { name: 'get_current_plan', arguments: '{}' },
              },
            ],
          }
        }
        return {
          content: '本周按计划练 3 次。肩部还有不适时先不要做过顶动作。',
          toolCalls: [],
        }
      },
    }
    const result = await runAgent({
      systemPrompt: 'test',
      history: [],
      userMessage: '本周怎么练？',
      provider,
      toolContext: ctx,
      onProgress: (event) => events.push(`${event.status}:${event.tool ?? ''}`),
    })
    expect(result.content).toContain('本周按计划')
    expect(result.toolTrace).toHaveLength(1)
    expect(result.toolTrace[0].tool).toBe('get_current_plan')
    expect(result.toolTrace[0].status).toBe('ok')
    expect(events).toContain('tool_running:get_current_plan')
    expect(events).toContain('tool_ok:get_current_plan')
    expect(repos.plans.getCurrent()?.version).toBe(1)
  })

  it('工具错误会回传给模型，而不是中断循环', async () => {
    const { ctx } = freshSetup()
    let calls = 0
    const provider: ChatProvider = {
      async chat(messages): Promise<LlmResponse> {
        calls += 1
        if (calls === 1) {
          return {
            content: null,
            toolCalls: [
              {
                id: 'call_bad',
                type: 'function',
                function: { name: 'get_plan_week', arguments: '{"week":9}' },
              },
            ],
          }
        }
        const toolMessage = messages.find((message) => message.role === 'tool')
        expect(toolMessage?.content).toContain('找不到')
        return { content: '计划只有 8 周，我换一种说法。', toolCalls: [] }
      },
    }
    const result = await runAgent({
      systemPrompt: 'test',
      history: [],
      userMessage: '第 9 周练什么？',
      provider,
      toolContext: ctx,
    })
    expect(result.content).toContain('8 周')
    expect(result.toolTrace[0].status).toBe('error')
  })
})

describe('OpenAI 兼容 Provider', () => {
  it('URL 兼容 baseURL / /v1 / proxy', () => {
    expect(chatCompletionsUrl({ baseURL: 'https://api.deepseek.com', model: 'x', apiKey: 'k', temperature: 0.3 })).toBe(
      'https://api.deepseek.com/chat/completions',
    )
    expect(chatCompletionsUrl({ baseURL: 'https://api.deepseek.com/v1', model: 'x', apiKey: 'k', temperature: 0.3 })).toBe(
      'https://api.deepseek.com/v1/chat/completions',
    )
    expect(
      chatCompletionsUrl({
        baseURL: 'https://api.deepseek.com/v1',
        model: 'x',
        apiKey: 'k',
        temperature: 0.3,
        proxyUrl: 'https://proxy.example.com/chat',
      }),
    ).toBe('https://proxy.example.com/chat')
    expect(
      chatCompletionsUrl({
        baseURL: 'https://api.deepseek.com/v1/chat/completions',
        model: 'x',
        apiKey: 'k',
        temperature: 0.3,
      }),
    ).toBe('https://api.deepseek.com/v1/chat/completions')
  })

  it('解析 tool_calls 与最终文本', async () => {
    const transport: LlmTransport = {
      async post(_request: LlmTransportRequest) {
        return {
          statusCode: 200,
          data: {
            choices: [
              {
                message: {
                  content: null,
                  tool_calls: [
                    {
                      id: 't1',
                      type: 'function',
                      function: { name: 'get_current_plan', arguments: '{}' },
                    },
                  ],
                },
              },
            ],
            usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
          },
        }
      },
    }
    const provider = new OpenAiCompatibleProvider(
      { baseURL: 'https://api.deepseek.com/v1', model: 'deepseek-chat', apiKey: 'sk-test', temperature: 0.3 },
      transport,
      { maxRetries: 0 },
    )
    const response = await provider.chat([{ role: 'user', content: 'hi' }])
    expect(response.toolCalls).toHaveLength(1)
    expect(response.toolCalls[0].function.name).toBe('get_current_plan')
    expect(response.usage?.totalTokens).toBe(15)
  })

  it('缺少 Key 时给出中文提示', async () => {
    const transport: LlmTransport = { async post() { throw new Error('should not call') } }
    const provider = new OpenAiCompatibleProvider(
      { baseURL: 'https://api.deepseek.com/v1', model: 'deepseek-chat', apiKey: '', temperature: 0.3 },
      transport,
      { maxRetries: 0 },
    )
    await expect(provider.chat([{ role: 'user', content: 'hi' }])).rejects.toMatchObject({
      name: 'LlmError',
      code: 'missing_api_key',
    })
  })

  it('429 自动重试后成功', async () => {
    let calls = 0
    const post = vi.fn(async () => {
      calls += 1
      if (calls === 1) return { statusCode: 429, data: { error: { message: 'rate limit' } } }
      return { statusCode: 200, data: { choices: [{ message: { content: 'ok' } }] } }
    })
    const provider = new OpenAiCompatibleProvider(
      { baseURL: 'https://api.deepseek.com/v1', model: 'deepseek-chat', apiKey: 'sk-test', temperature: 0.3 },
      { post },
      { maxRetries: 1, retryDelayMs: 0 },
    )
    const response = await provider.chat([{ role: 'user', content: 'hi' }])
    expect(response.content).toBe('ok')
    expect(post).toHaveBeenCalledTimes(2)
  })

  it('4xx 非 429 不重试', async () => {
    let calls = 0
    const provider = new OpenAiCompatibleProvider(
      { baseURL: 'https://api.deepseek.com/v1', model: 'deepseek-chat', apiKey: 'bad', temperature: 0.3 },
      {
        async post() {
          calls += 1
          return { statusCode: 401, data: { error: { message: 'invalid key' } } }
        },
      },
      { maxRetries: 2, retryDelayMs: 0 },
    )
    await expect(provider.chat([{ role: 'user', content: 'hi' }])).rejects.toBeInstanceOf(LlmError)
    expect(calls).toBe(1)
  })
})

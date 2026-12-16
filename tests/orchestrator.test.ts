import { describe, expect, it } from 'vitest'
import { classifyIntentByRules, extractUrl, routeIntent } from '@/agent/orchestrator/intentRouter'
import {
  extractCheckinSlots,
  extractProfileSlots,
  missingPlanSlots,
  mergedPlanSlots,
  checkinQuestions,
} from '@/agent/orchestrator/slots'
import { handleUserMessage, type OrchestratorDeps } from '@/agent/orchestrator/engine'
import { SettingsSchema, type ConversationState } from '@/core/domain/schema'
import { MemoryKeyValueStore } from '@/services/memoryStore'
import { createRepositories } from '@/services/repositories'
import { LocalBffClient } from '@/services/localBffClient'
import type { BffClient } from '@/services/bffTypes'
import { demoProfile } from './fixtures'
import { generatePlan } from '@/core/plan/generator'
import type { ChatProvider } from '@/agent/types'

describe('意图识别', () => {
  it('识别链接导入/计划/打卡/视频/修改意图', () => {
    expect(classifyIntentByRules('https://www.xiaohongshu.com/explore/abc')?.intent).toBe('link_import')
    expect(classifyIntentByRules('帮我制定一个训练计划')?.intent).toBe('plan_generate')
    expect(classifyIntentByRules('把计划改轻一点')?.intent).toBe('plan_modify')
    expect(classifyIntentByRules('今天练了1小时，7分')?.intent).toBe('checkin_daily')
    expect(classifyIntentByRules('今天有什么V2攀岩视频')?.intent).toBe('daily_feed')
    expect(classifyIntentByRules('挂脚是什么')?.intent).toBe('climbing_qa')
    expect(classifyIntentByRules('今天杭州天气怎么样')?.intent).toBe('general_qa')
    expect(classifyIntentByRules('你好')?.intent).toBe('smalltalk')
  })

  it('提取 URL 与低置信度走 LLM 分类', async () => {
    expect(extractUrl('看看这个 https://v.douyin.com/abc123，不错')).toContain('v.douyin.com')
    const provider: ChatProvider = {
      chat: async () => ({
        content: '{"intent":"training_requirement","confidence":0.91}',
        toolCalls: [],
      }),
    }
    const result = await routeIntent('随便说点什么', provider)
    expect(result.intent).toBe('training_requirement')
    expect(result.source).toBe('llm')
  })
})

describe('槽位抽取', () => {
  it('从自然语言抽取计划槽位', () => {
    const slots = extractProfileSlots('抱石，入门，一周三次，每次1小时，8周，无器械，没有伤')
    expect(slots.goal).toBe('boulder')
    expect(slots.level).toBe('beginner')
    expect(slots.daysPerWeek).toBe(3)
    expect(slots.sessionMinutes).toBe(60)
    expect(slots.planWeeks).toBe(8)
    expect(slots.equipment).toEqual(['none'])
    expect(slots.painAreas).toEqual([])
    expect(missingPlanSlots(mergedPlanSlots({ slots }))).toEqual([])
  })

  it('抽取肩膀疼痛与设备', () => {
    const slots = extractProfileSlots('进阶，每周4次，每次90分钟，岩馆加指力板，肩膀有点疼')
    expect(slots.level).toBe('intermediate')
    expect(slots.daysPerWeek).toBe(4)
    expect(slots.sessionMinutes).toBe(90)
    expect(slots.equipment).toEqual(expect.arrayContaining(['wall', 'hangboard']))
    expect(slots.painAreas).toEqual(['shoulder'])
  })

  it('抽取每日打卡字段并识别缺失问题', () => {
    const slots = extractCheckinSlots('今天练了1小时，7分，肩膀有点酸，睡7小时')
    expect(slots.trained).toBe(true)
    expect(slots.avgRpe).toBe(7)
    expect(slots.painLocation).toBe('shoulder')
    expect(slots.sleepHours).toBe(7)
    expect(checkinQuestions(slots).some((q) => q.includes('疼痛'))).toBe(true)

    const rest = extractCheckinSlots('今天休息，没练，睡8小时')
    expect(rest.trained).toBe(false)
  })
})

function baseDeps(repos: ReturnType<typeof createRepositories>, state?: ConversationState): OrchestratorDeps {
  return {
    repos,
    profile: repos.profile.get(),
    planVersion: repos.plans.getCurrent(),
    memory: repos.memory.get(),
    decisions: repos.decisions.list(),
    state,
    settings: SettingsSchema.parse({ llm: { baseURL: 'https://api.deepseek.com/v1', model: 'deepseek-chat', apiKey: '', proxyUrl: '', temperature: 0.3 } }),
    bff: new LocalBffClient(),
    history: repos.chat.get(),
    now: '2026-12-16T10:00:00.000Z',
  }
}

describe('对话编排主流程', () => {
  it('通过槽位收集生成计划草稿并确认保存 v1', async () => {
    const repos = createRepositories(new MemoryKeyValueStore())
    const first = await handleUserMessage(baseDeps(repos), '帮我制定一个训练计划')
    expect(first.intent).toBe('plan_generate')
    expect(first.state.awaiting).toBe('plan_slots')
    expect(first.cards[0].type).toBe('slot')

    const second = await handleUserMessage(
      baseDeps(repos, first.state),
      '抱石，入门，一周三次，每次1小时，8周，无器械，没有伤',
    )
    expect(second.state.awaiting).toBe('plan_confirm')
    expect(repos.planDraft.get()?.plan.weeks).toHaveLength(8)
    expect(second.cards.some((card) => card.type === 'plan_preview')).toBe(true)

    const third = await handleUserMessage(baseDeps(repos, second.state), '确认')
    expect(third.state.awaiting).toBe('none')
    expect(repos.profile.get()?.goal).toBe('boulder')
    expect(repos.plans.getCurrent()?.plan.weeks).toHaveLength(8)
    expect(repos.planDraft.get()).toBeUndefined()
  })

  it('生成计划时默认使用本地称呼作为昵称', async () => {
    const repos = createRepositories(new MemoryKeyValueStore())
    const identity = {
      nickname: '小岩',
      createdAt: '2026-12-16T10:00:00.000Z',
      updatedAt: '2026-12-16T10:00:00.000Z',
    }
    const first = await handleUserMessage(
      { ...baseDeps(repos), identity },
      '帮我制定一个训练计划',
    )
    const preview = await handleUserMessage(
      { ...baseDeps(repos, first.state), identity },
      '抱石，入门，一周三次，每次1小时，8周，无器械，没有伤',
    )
    expect(preview.state.awaiting).toBe('plan_confirm')
    expect(repos.planDraft.get()?.profile.nickname).toBe('小岩')
  })

  it('逐项点击槽位快捷选项时不会卡在同一个问题', async () => {
    const repos = createRepositories(new MemoryKeyValueStore())
    let state: ConversationState | undefined
    const answers = [
      '帮我制定一个训练计划',
      '抱石',
      '入门',
      '3 天',
      '60 分钟',
      '4 周',
      '只有岩馆/抱石墙',
      '无',
    ]
    let last: Awaited<ReturnType<typeof handleUserMessage>> | undefined
    for (const answer of answers) {
      last = await handleUserMessage(baseDeps(repos, state), answer)
      state = last.state
    }
    expect(last?.state.awaiting).toBe('plan_confirm')
    const draft = repos.planDraft.get()
    expect(draft?.profile.daysPerWeek).toBe(3)
    expect(draft?.profile.sessionMinutes).toBe(60)
    expect(draft?.profile.planWeeks).toBe(4)
    expect(draft?.profile.equipment).toEqual(expect.arrayContaining(['wall', 'boulder']))
    expect(draft?.profile.painAreas).toEqual([])
    expect(last?.cards.some((card) => card.type === 'plan_preview')).toBe(true)
  })

  it('选择抱石墙器械不会覆盖路线目标，疼痛部位可单独回答', async () => {
    const repos = createRepositories(new MemoryKeyValueStore())
    const first = await handleUserMessage(baseDeps(repos), '帮我制定一个训练计划')
    const second = await handleUserMessage(baseDeps(repos, first.state), '路线')
    const third = await handleUserMessage(baseDeps(repos, second.state), '入门')
    const fourth = await handleUserMessage(baseDeps(repos, third.state), '一周三次')
    const fifth = await handleUserMessage(baseDeps(repos, fourth.state), '90分钟')
    const sixth = await handleUserMessage(baseDeps(repos, fifth.state), '8周')
    const seventh = await handleUserMessage(baseDeps(repos, sixth.state), '只有岩馆/抱石墙')
    const eighth = await handleUserMessage(baseDeps(repos, seventh.state), '肩')
    expect(eighth.state.awaiting).toBe('plan_confirm')
    const draft = repos.planDraft.get()
    expect(draft?.profile.goal).toBe('route')
    expect(draft?.profile.painAreas).toEqual(['shoulder'])
  })

  it('对话式每日打卡、重复提交与补打拒绝', async () => {
    const repos = createRepositories(new MemoryKeyValueStore())
    const planState = await handleUserMessage(baseDeps(repos), '帮我制定一个训练计划')
    const planPreview = await handleUserMessage(
      baseDeps(repos, planState.state),
      '抱石，入门，一周三次，每次1小时，8周，无器械，没有伤',
    )
    await handleUserMessage(baseDeps(repos, planPreview.state), '确认')

    const checkin = await handleUserMessage(
      baseDeps(repos, repos.conversationState.get()),
      '今天练了1小时，7分，肩膀有点酸，睡7小时',
    )
    expect(checkin.intent).toBe('checkin_daily')
    expect(checkin.state.awaiting).toBe('checkin_slots')

    const answered = await handleUserMessage(baseDeps(repos, checkin.state), '3分')
    expect(answered.state.awaiting).toBe('checkin_confirm')
    expect(answered.state.pendingCheckin?.painMax).toBe(3)
    expect(answered.state.pendingCheckin?.avgRpe).toBe(7)

    const saved = await handleUserMessage(baseDeps(repos, answered.state), '确认')
    expect(saved.state.awaiting).toBe('none')
    const rows = repos.dailyCheckins.list()
    expect(rows).toHaveLength(1)
    expect(rows[0].painLocation).toBe('shoulder')
    expect(rows[0].avgRpe).toBe(7)

    const duplicate = await handleUserMessage(
      baseDeps(repos, repos.conversationState.get()),
      '补昨天的打卡',
    )
    expect(duplicate.content).toContain('不能补打')

    const again = await handleUserMessage(
      baseDeps(repos, repos.conversationState.get()),
      '记录今天的打卡，今天又练了',
    )
    expect(again.content).toContain('每天只能打卡一次')
    expect(repos.dailyCheckins.list()).toHaveLength(1)
  })

  it('链接导入走粘贴兜底、候选确认与用户动作库', async () => {
    const repos = createRepositories(new MemoryKeyValueStore())
    const link = await handleUserMessage(
      baseDeps(repos),
      'https://www.xiaohongshu.com/explore/abc123 学一下这个动作',
    )
    expect(link.intent).toBe('link_import')
    expect(link.state.awaiting).toBe('link_paste')

    const pasted = await handleUserMessage(
      baseDeps(repos, link.state),
      '今天教大家一个练脚法的动作：挂脚练习，每组8次做3组，脚尖勾住岩点，核心收紧',
    )
    expect(pasted.state.awaiting).toBe('library_confirm')
    expect(repos.importProposals.list()).toHaveLength(1)
    expect(pasted.cards.some((card) => card.type === 'library_candidates')).toBe(true)

    const confirmed = await handleUserMessage(baseDeps(repos, pasted.state), '确认导入')
    expect(confirmed.content).toContain('加入你的本地动作库')
    expect(repos.userLibrary.list()).toHaveLength(1)
    expect(repos.userLibrary.list()[0].name).toContain('挂脚')
  })

  it('每日 V2 视频在无后端时返回本地兜底卡片', async () => {
    const repos = createRepositories(new MemoryKeyValueStore())
    const res = await handleUserMessage(baseDeps(repos), '今天有什么V2攀岩视频')
    expect(res.intent).toBe('daily_feed')
    const card = res.cards.find((item) => item.type === 'daily_feed')
    expect(card).toBeDefined()
    const items = (card?.data as any)?.items ?? []
    expect(items.length).toBeGreaterThan(0)
    expect((card?.data as any)?.isFallback).toBe(true)
  })
})

describe('联网搜索工具与 Skill 权限', () => {
  it('web_search 返回精简来源，无后端时降级而不报错', async () => {
    const { executeTool, TOOL_DEFINITIONS } = await import('@/agent/tools')
    const { SKILLS } = await import('@/agent/skills/registry')
    const repos = createRepositories(new MemoryKeyValueStore())
    const base = baseDeps(repos)
    const withSearch = await executeTool(
      'web_search',
      { query: '挂脚 攀岩', freshness: 'month', maxResults: 3 },
      {
        repos,
        now: base.now,
        currentSkill: 'climbing_qa',
        searchWeb: async () => ({
          ok: true,
          provider: 'bocha',
          cached: false,
          results: [
            {
              title: '攀岩脚法',
              url: 'https://example.com/hook',
              source: 'example.com',
              snippet: '挂脚教学',
            },
          ],
        }),
      },
    )
    expect(withSearch.ok).toBe(true)
    expect((withSearch.data as any).results).toHaveLength(1)

    const unavailable = await executeTool('web_search', { query: 'x' }, { repos, now: base.now })
    expect(unavailable.ok).toBe(true)
    expect((unavailable.data as any).unavailable).toBe(true)

    const qaSkill = SKILLS.climbing_qa
    const allowed = TOOL_DEFINITIONS.filter((tool) =>
      qaSkill.allowedTools.includes(tool.function.name),
    ).map((tool) => tool.function.name)
    expect(allowed).toContain('web_search')
    expect(allowed).not.toContain('propose_plan_change')
    expect(SKILLS.checkin_daily.allowedTools).not.toContain('web_search')
  })
})


describe('Skill 级联网问答链路', () => {
  it('general_qa 无档案也能联网搜索天气并引用来源', async () => {
    const repos = createRepositories(new MemoryKeyValueStore())
    let searchCalled = 0
    const bff: BffClient = {
      mode: 'http',
      search: async (request) => {
        expect(request.skillId).toBe('general_qa')
        searchCalled += 1
        return {
          ok: true,
          provider: 'bocha',
          cached: false,
          costRmb: 0.03,
          results: [
            {
              title: '杭州天气预报',
              url: 'https://example.com/hangzhou-weather',
              source: 'example.com',
              snippet: '杭州今日多云，12-18℃。',
              publishedAt: '2026-12-16',
            },
          ],
        }
      },
      extractLink: async (url) => ({ ok: true, url, needsPaste: true }),
      getV2Feed: async (date) => ({ ok: true, date, items: [] }),
      chatProxy: async () => ({ statusCode: 200, data: {} }),
    }

    let calls = 0
    const allowedToolNames: string[][] = []
    const provider: ChatProvider = {
      chat: async (_messages, tools) => {
        calls += 1
        allowedToolNames.push((tools ?? []).map((tool) => tool.function.name))
        if (calls === 1) {
          return {
            content: '',
            toolCalls: [
              {
                id: 'call_weather',
                type: 'function',
                function: {
                  name: 'web_search',
                  arguments: JSON.stringify({ query: '杭州 今天 天气', freshness: 'day', maxResults: 3 }),
                },
              },
            ],
          }
        }
        return { content: '杭州今天多云，12-18℃ [1]。', toolCalls: [] }
      },
    }

    const result = await handleUserMessage(
      { ...baseDeps(repos), provider, bff },
      '今天杭州天气怎么样',
    )
    expect(result.intent).toBe('general_qa')
    expect(result.skill).toBe('general_qa')
    expect(searchCalled).toBe(1)
    expect(result.sources).toHaveLength(1)
    expect(result.content).toContain('[1]')
    expect(allowedToolNames[0]).toEqual(['web_search'])
  })

  it('climbing_qa 允许 web_search、收集引用来源并记录用量', async () => {
    const repos = createRepositories(new MemoryKeyValueStore())
    const profile = demoProfile()
    repos.profile.save(profile)
    const plan = generatePlan(profile, { now: '2026-12-14T08:00:00.000Z' })
    repos.plans.saveVersion(plan, { createdAt: plan.generatedAt, note: 'v1' })

    let searchCalled = 0
    const bff: BffClient = {
      mode: 'http',
      search: async () => {
        searchCalled += 1
        return {
          ok: true,
          provider: 'bocha',
          cached: false,
          costRmb: 0.03,
          results: [
            {
              title: '上海岩馆公开课信息',
              url: 'https://example.com/shanghai-climbing',
              source: 'example.com',
              snippet: '本周末有攀岩公开课。',
              publishedAt: '2026-12-15',
            },
          ],
        }
      },
      extractLink: async (url) => ({ ok: true, url, needsPaste: true }),
      getV2Feed: async (date) => ({ ok: true, date, items: [] }),
      chatProxy: async () => ({ statusCode: 200, data: {} }),
    }

    let calls = 0
    const allowedToolNames: string[][] = []
    const provider: ChatProvider = {
      chat: async (_messages, tools) => {
        calls += 1
        allowedToolNames.push((tools ?? []).map((tool) => tool.function.name))
        if (calls === 1) {
          return {
            content: '',
            toolCalls: [
              {
                id: 'call_1',
                type: 'function',
                function: {
                  name: 'web_search',
                  arguments: JSON.stringify({ query: '上海 攀岩 公开课', freshness: 'week', maxResults: 3 }),
                },
              },
            ],
            usage: { promptTokens: 400, completionTokens: 20, totalTokens: 420 },
          }
        }
        return {
          content: '本周末上海有攀岩公开课 [1]。',
          toolCalls: [],
          usage: { promptTokens: 500, completionTokens: 30, totalTokens: 530 },
        }
      },
    }

    const deps: OrchestratorDeps = {
      ...baseDeps(repos),
      provider,
      bff,
    }
    const result = await handleUserMessage(deps, '上海最近有什么攀岩公开课')
    expect(result.intent).toBe('climbing_qa')
    expect(result.skill).toBe('climbing_qa')
    expect(searchCalled).toBe(1)
    expect(result.sources).toHaveLength(1)
    expect(result.content).toContain('[1]')
    expect(allowedToolNames[0]).toContain('web_search')
    expect(allowedToolNames[0]).not.toContain('propose_plan_change')
    expect(allowedToolNames[0]).not.toContain('get_profile')
    expect(repos.usage.list().some((item) => item.kind === 'search')).toBe(true)
    expect(repos.usage.list().some((item) => item.kind === 'llm')).toBe(true)
  })
})

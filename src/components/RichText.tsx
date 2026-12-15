import type { ReactNode } from 'react'
import { View, Text } from '@tarojs/components'

type Block =
  | { type: 'paragraph'; lines: string[] }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'heading'; text: string }
  | { type: 'quote'; lines: string[] }
  | { type: 'code'; lines: string[] }

function stripLinks(line: string): string {
  return line.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
}

function inlineNodes(line: string): ReactNode[] {
  const text = stripLinks(line)
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter((part) => part !== '')
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <Text key={index} className='md-strong'>
          {part.slice(2, -2)}
        </Text>
      )
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <Text key={index} className='md-code-inline'>
          {part.slice(1, -1)}
        </Text>
      )
    }
    return <Text key={index}>{part}</Text>
  })
}

function parseBlocks(source: string): Block[] {
  const blocks: Block[] = []
  let paragraph: string[] = []
  let quote: string[] = []
  let list: { ordered: boolean; items: string[] } | null = null
  let code: string[] | null = null

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({ type: 'paragraph', lines: paragraph })
      paragraph = []
    }
  }
  const flushQuote = () => {
    if (quote.length) {
      blocks.push({ type: 'quote', lines: quote })
      quote = []
    }
  }
  const flushList = () => {
    if (list) {
      blocks.push({ type: 'list', ...list })
      list = null
    }
  }
  const flushAll = () => {
    flushParagraph()
    flushQuote()
    flushList()
  }

  for (const rawLine of source.replace(/\r\n/g, '\n').split('\n')) {
    const line = rawLine.trimEnd()

    if (line.trim().startsWith('```')) {
      if (code) {
        blocks.push({ type: 'code', lines: code })
        code = null
      } else {
        flushAll()
        code = []
      }
      continue
    }
    if (code) {
      code.push(rawLine)
      continue
    }
    if (!line.trim()) {
      flushAll()
      continue
    }
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      flushAll()
      continue
    }

    const heading = /^\s*#{1,6}\s+(.+)$/.exec(line)
    if (heading) {
      flushAll()
      blocks.push({ type: 'heading', text: heading[1] })
      continue
    }

    const bullet = /^\s*[-*•]\s+(.+)$/.exec(line)
    if (bullet) {
      flushParagraph()
      flushQuote()
      if (list?.ordered) flushList()
      if (!list) list = { ordered: false, items: [] }
      list.items.push(bullet[1])
      continue
    }

    const ordered = /^\s*\d+[.、)]\s+(.+)$/.exec(line)
    if (ordered) {
      flushParagraph()
      flushQuote()
      if (list && !list.ordered) flushList()
      if (!list) list = { ordered: true, items: [] }
      list.items.push(ordered[1])
      continue
    }

    if (/^\s*>\s?/.test(line)) {
      flushParagraph()
      flushList()
      quote.push(line.replace(/^\s*>\s?/, ''))
      continue
    }

    flushQuote()
    flushList()
    paragraph.push(line)
  }

  if (code) blocks.push({ type: 'code', lines: code })
  flushAll()
  return blocks
}

/**
 * 轻量 Markdown 渲染：只支持对话里实际会出现的标题、列表、加粗、行内代码和代码块。
 * 不使用 innerHTML，避免模型输出变成任意 HTML。
 */
export function RichText({ text }: { text: string }) {
  const blocks = parseBlocks(text)
  if (blocks.length === 0) return null

  return (
    <View className='md'>
      {blocks.map((block, index) => {
        if (block.type === 'heading') {
          return (
            <Text key={`h-${index}`} className='md-h'>
              {inlineNodes(block.text)}
            </Text>
          )
        }
        if (block.type === 'code') {
          return (
            <View key={`code-${index}`} className='md-code'>
              <Text>{block.lines.join('\n')}</Text>
            </View>
          )
        }
        if (block.type === 'quote') {
          return (
            <View key={`quote-${index}`} className='md-quote'>
              <Text>{block.lines.join('\n')}</Text>
            </View>
          )
        }
        if (block.type === 'list') {
          return (
            <View key={`list-${index}`} className='md-list'>
              {block.items.map((item, itemIndex) => (
                <View key={`item-${itemIndex}`} className='md-li'>
                  <Text className='md-bullet'>
                    {block.ordered ? `${itemIndex + 1}.` : '•'}
                  </Text>
                  <Text className='md-li-text'>{inlineNodes(item)}</Text>
                </View>
              ))}
            </View>
          )
        }
        const lines = block.lines
        return (
          <Text key={`p-${index}`} className='md-p'>
            {lines.map((line, lineIndex) => (
              <Text key={lineIndex}>
                {inlineNodes(line)}
                {lineIndex < lines.length - 1 ? '\n' : ''}
              </Text>
            ))}
          </Text>
        )
      })}
    </View>
  )
}

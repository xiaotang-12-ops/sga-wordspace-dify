"use client"

import React, { useState, useEffect, useRef, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import {
  Send,
  StopCircle,
  Paperclip,
  Image,
  FileText,
  Download,
  X,
  Plus,
  MessageSquare,
  Trash2,
  Settings,
  Bot,
  User,
  ArrowLeft,
  ArrowDown,
  Edit3,
  Check,
  MoreHorizontal,
  MoreVertical,
  Copy,
  Clock,
  RotateCcw,
  Menu,
  ChevronDown,
  ChevronUp,
  Loader2
} from "lucide-react"
import { nanoid } from 'nanoid'
import { marked } from 'marked'
import { toast } from 'sonner'
import SimpleContentRenderer from './simple-content-renderer'
import FileCard from './file-card'
import { EnhancedDifyClient, DifyStreamMessage } from '@/lib/enhanced-dify-client'
import { toText } from '@/app/utils/text'

// 打字效果组件
interface TypewriterEffectProps {
  content: string
  speed?: number
  agentConfig?: any
  attachments?: FileAttachment[]
}

const TypewriterEffect: React.FC<TypewriterEffectProps> = ({ content, speed = 30, agentConfig, attachments = [] }) => {
  const [displayedContent, setDisplayedContent] = useState('')
  const [currentIndex, setCurrentIndex] = useState(0)
  const contentRef = useRef('')

  // 确保content是字符串
  const safeContent = toText(content, '')

  useEffect(() => {
    // 如果内容变化了（流式更新）
    if (safeContent !== contentRef.current) {
      console.log('[TypewriterEffect] 内容更新:', {
        oldContent: contentRef.current.substring(0, 50) + (contentRef.current.length > 50 ? '...' : ''),
        newContent: safeContent.substring(0, 50) + (safeContent.length > 50 ? '...' : ''),
        contentType: typeof safeContent,
        contentLength: safeContent.length
      })

      contentRef.current = safeContent
      // 重置显示状态，从新内容的当前显示长度开始
      if (safeContent.startsWith(displayedContent)) {
        // 新内容包含当前显示的内容，继续从当前位置打字
        setCurrentIndex(displayedContent.length)
      } else {
        // 完全新的内容，重新开始
        setDisplayedContent('')
        setCurrentIndex(0)
      }
    }
  }, [safeContent, displayedContent.length, currentIndex])

  useEffect(() => {
    if (currentIndex < contentRef.current.length) {
      const timer = setTimeout(() => {
        setDisplayedContent(contentRef.current.substring(0, currentIndex + 1))
        setCurrentIndex(prev => prev + 1)
      }, speed)
      return () => clearTimeout(timer)
    }
  }, [currentIndex, speed])

  // 创建与 EnhancedMessageContent 相同的自定义渲染器
  const renderer = new marked.Renderer()

  // 重写图片渲染逻辑
  renderer.image = ({ href, title, text }: { href: string; title: string | null; text: string }) => {
    // 检查这个图片URL是否已经作为附件存在，如果是则不在Markdown中显示
    const existsAsAttachment = attachments.some(att => {
      if (!att.url) return false

      // 提取URL的基础部分（去掉查询参数）
      const baseUrl = att.url.split('?')[0]
      const hrefBase = href.split('?')[0]

      return baseUrl === hrefBase || baseUrl.endsWith(hrefBase) || hrefBase.endsWith(baseUrl)
    })

    if (existsAsAttachment) {
      return '' // 如果已作为附件存在，不在Markdown中显示
    }

    let imageSrc = href

    // 如果是Dify的相对路径图片，转换为完整URL
    if (href.startsWith('/files/tools/') && agentConfig?.difyUrl) {
      const difyBaseUrl = agentConfig.difyUrl.replace(/\/v1$/, '')
      const fullUrl = `${difyBaseUrl}${href}`

      // 对于带签名的Dify URL，需要传递API Key
      const apiKeyParam = agentConfig?.difyKey ? `&apiKey=${encodeURIComponent(agentConfig.difyKey)}` : ''
      imageSrc = `/api/proxy-image?url=${encodeURIComponent(fullUrl)}${apiKeyParam}`
    }

    return `<img src="${imageSrc}" alt="${text}" title="${title || ''}" style="max-width: 400px; max-height: 300px; border-radius: 8px; cursor: pointer;" onclick="window.open('${imageSrc}', '_blank')" />`
  }

  // 重写链接渲染逻辑，处理Dify的图片下载链接
  renderer.link = ({ href, title, tokens }: any) => {
    const text = tokens[0]?.raw || href
    let linkHref = href

    // 如果是Dify的图片文件链接，检查是否已作为附件存在
    if (href.startsWith('/files/tools/') && (href.endsWith('.png') || href.endsWith('.jpg') || href.endsWith('.jpeg') || href.endsWith('.gif') || href.endsWith('.webp'))) {
      const existsAsAttachment = attachments.some(att => att.url && att.url.includes(href))
      if (existsAsAttachment) {
        return '' // 如果已作为附件存在，不显示链接
      }
    }

    // 如果是Dify的相对路径链接，转换为完整URL
    if (href.startsWith('/files/tools/') && agentConfig?.difyUrl) {
      const difyBaseUrl = agentConfig.difyUrl.replace(/\/v1$/, '')
      linkHref = `${difyBaseUrl}${href}`
    }

    return `<a href="${linkHref}" title="${title || ''}" target="_blank" rel="noopener noreferrer" style="color: #3b82f6; text-decoration: underline;">${text}</a>`
  }

  return (
    <div
      className="message-content"
      style={{
        maxWidth: '100%',
        wordWrap: 'break-word',
        overflowWrap: 'break-word'
      }}
      dangerouslySetInnerHTML={{
        __html: displayedContent ? marked.parse(displayedContent, {
          breaks: true,
          gfm: true,
          async: false,
          renderer: renderer
        }) as string : ''
      }}
    />
  )
}

// 加载动画组件
const DEFAULT_TYPING_MESSAGES = [
  '正在思考中...',
  '正在分析问题...',
  '正在整理答案，请稍等...',
]

const DEFAULT_THINK_SPEED_TPS = 10
const MIN_THINK_SPEED_TPS = 1
const MAX_THINK_SPEED_TPS = 100

const clampThinkSpeed = (value: number): number => {
  if (!Number.isFinite(value)) return DEFAULT_THINK_SPEED_TPS
  return Math.min(MAX_THINK_SPEED_TPS, Math.max(MIN_THINK_SPEED_TPS, Math.round(value)))
}

const THINK_OPEN_REGEX = /[\[【]\s*(?:THINK|思考|开始思考)\s*[\]】]/i
const THINK_OPEN_REGEX_GLOBAL = /[\[【]\s*(?:THINK|思考|开始思考)\s*[\]】]/gi
const THINK_CLOSE_REGEX = /[\[【]\s*\/\s*(?:THINK|思考)\s*[\]】]|[\[【]\s*(?:结束思考)\s*[\]】]/i
const ANSWER_OPEN_REGEX = /\[(?:ANSWER|答复|最终回答)\]|【(?:ANSWER|答复|最终回答)】/i
const ANSWER_CLOSE_REGEX = /\[\/(?:ANSWER|答复|最终回答)\]|【\/(?:ANSWER|答复|最终回答)】/i

const sanitizeThinkingText = (rawText: string): string => {
  const safeText = toText(rawText, '')
  return safeText
    .replace(/<\s*\/?\s*think\s*>/gi, '')
    .replace(/[\[【]\s*(?:THINK|思考|开始思考)\s*[\]】]/gi, '')
    .replace(/[\[【]\s*\/\s*(?:THINK|思考)\s*[\]】]/gi, '')
    .replace(/[\[【]\s*(?:结束思考)\s*[\]】]/gi, '')
    .trim()
}

const mergeStreamText = (currentText: string, incomingText: string): string => {
  const current = toText(currentText, '')
  const incoming = toText(incomingText, '')

  if (!incoming) return current
  if (!current) return incoming
  if (incoming === current) return current

  // 兼容“累计全量”模式：incoming 是 current 的完整扩展
  if (incoming.startsWith(current)) return incoming

  // 兼容“重复片段重发”模式：incoming 恰好是 current 末尾，直接忽略
  if (current.endsWith(incoming)) return current

  const maxOverlap = Math.min(current.length, incoming.length)
  for (let overlap = maxOverlap; overlap > 0; overlap -= 1) {
    if (current.slice(-overlap) === incoming.slice(0, overlap)) {
      return `${current}${incoming.slice(overlap)}`
    }
  }

  return `${current}${incoming}`
}

const mergeThinkingContent = (currentThinking: string, incomingThinking: string): string => {
  const current = sanitizeThinkingText(currentThinking)
  const incoming = sanitizeThinkingText(incomingThinking)
  return mergeStreamText(current, incoming).trim()
}

const tryExtractBetweenMarkers = (rawText: string, openRegex: RegExp, closeRegex: RegExp): { value: string, rest: string } | null => {
  const openMatch = openRegex.exec(rawText)
  if (!openMatch || openMatch.index < 0) return null

  const openStart = openMatch.index
  const openEnd = openStart + openMatch[0].length
  const remaining = rawText.slice(openEnd)
  const closeMatch = closeRegex.exec(remaining)
  if (!closeMatch || closeMatch.index < 0) return null

  const closeStart = openEnd + closeMatch.index
  const closeEnd = closeStart + closeMatch[0].length

  return {
    value: rawText.slice(openEnd, closeStart).trim(),
    rest: `${rawText.slice(0, openStart)} ${rawText.slice(closeEnd)}`.trim()
  }
}

const extractThinkingAndAnswer = (rawText: string): { thinking: string, answer: string } => {
  const safeRaw = toText(rawText, '').trim()
  if (!safeRaw) return { thinking: '', answer: '' }

  // 1) 优先处理成对标记：[THINK]...[/THINK]
  const thinkPair = tryExtractBetweenMarkers(safeRaw, THINK_OPEN_REGEX, THINK_CLOSE_REGEX)
  if (thinkPair) {
    const answerPair = tryExtractBetweenMarkers(thinkPair.rest, /\[(?:ANSWER|答复|最终回答)\]|【(?:ANSWER|答复|最终回答)】/i, /\[\/(?:ANSWER|答复|最终回答)\]|【\/(?:ANSWER|答复|最终回答)】/i)
    return {
      thinking: sanitizeThinkingText(thinkPair.value),
      answer: toText(answerPair?.value || thinkPair.rest, '').trim()
    }
  }

  // 2) 双开标记：[THINK]... [THINK] ...（兼容大小写、空格、全角）
  THINK_OPEN_REGEX_GLOBAL.lastIndex = 0
  const repeatedThinkMatches = [...safeRaw.matchAll(THINK_OPEN_REGEX_GLOBAL)]
  if (repeatedThinkMatches.length >= 2) {
    const first = repeatedThinkMatches[0]
    const second = repeatedThinkMatches[1]
    const firstEnd = (first.index || 0) + first[0].length
    const secondStart = second.index || 0
    const secondEnd = secondStart + second[0].length

    return {
      thinking: sanitizeThinkingText(safeRaw.slice(firstEnd, secondStart)),
      answer: toText(safeRaw.slice(secondEnd), '').trim()
    }
  }

  // 3) 只有一个 THINK 标记时，视为思考流进行中（第二个 THINK 可能还在后续分片）
  const singleThinkMatch = THINK_OPEN_REGEX.exec(safeRaw)
  if (singleThinkMatch && singleThinkMatch.index >= 0) {
    const start = singleThinkMatch.index + singleThinkMatch[0].length
    return {
      thinking: sanitizeThinkingText(safeRaw.slice(start)),
      answer: ''
    }
  }

  // 4) 只有 ANSWER 标记时，提取答案
  const answerPairOnly = tryExtractBetweenMarkers(safeRaw, ANSWER_OPEN_REGEX, ANSWER_CLOSE_REGEX)
  if (answerPairOnly) {
    return { thinking: '', answer: toText(answerPairOnly.value, '').trim() }
  }

  return { thinking: '', answer: safeRaw }
}

const hasCompleteThinkSegment = (rawText: string): boolean => {
  const safeRaw = toText(rawText, '')
  if (!safeRaw) return false
  if (THINK_CLOSE_REGEX.test(safeRaw)) return true
  THINK_OPEN_REGEX_GLOBAL.lastIndex = 0
  const openMatches = [...safeRaw.matchAll(THINK_OPEN_REGEX_GLOBAL)]
  return openMatches.length >= 2
}

const ThinkingStreamPreview = ({
  content,
  tokensPerSecond,
  animate,
  showPendingAnswer,
  pendingAnswerText,
  onAnimationDone,
}: {
  content: string
  tokensPerSecond: number
  animate: boolean
  showPendingAnswer?: boolean
  pendingAnswerText?: string
  onAnimationDone?: () => void
}) => {
  const safeContent = sanitizeThinkingText(content)
  const [displayLength, setDisplayLength] = useState(animate ? 0 : safeContent.length)
  const [isCollapsed, setIsCollapsed] = useState(false)
  const [hasManualToggle, setHasManualToggle] = useState(false)
  const isAnimating = animate && displayLength < safeContent.length
  const animationDoneRef = useRef(false)

  const COLLAPSE_THRESHOLD = 180
  const COLLAPSED_PREVIEW_LENGTH = 140

  useEffect(() => {
    if (!safeContent) {
      setDisplayLength(0)
      return
    }

    if (!animate) {
      setDisplayLength(safeContent.length)
      return
    }

    setDisplayLength(prev => Math.min(prev, safeContent.length))
  }, [safeContent, animate])

  useEffect(() => {
    if (!safeContent || !isAnimating) return

    animationDoneRef.current = false
    const cps = Math.max(1, clampThinkSpeed(tokensPerSecond))
    const intervalMs = Math.max(16, Math.floor(1000 / cps))
    const timer = setInterval(() => {
      setDisplayLength(prev => (prev < safeContent.length ? prev + 1 : prev))
    }, intervalMs)

    return () => clearInterval(timer)
  }, [safeContent, tokensPerSecond, isAnimating])

  useEffect(() => {
    if (!animate || !safeContent) return
    if (isAnimating) return
    if (displayLength < safeContent.length) return
    if (animationDoneRef.current) return

    animationDoneRef.current = true
    onAnimationDone?.()
  }, [animate, safeContent, isAnimating, displayLength, onAnimationDone])

  const visibleContent = safeContent.slice(0, displayLength)
  const canCollapse = visibleContent.length > COLLAPSE_THRESHOLD

  useEffect(() => {
    if (!canCollapse) {
      setIsCollapsed(false)
      setHasManualToggle(false)
      return
    }

    if (isAnimating) {
      setIsCollapsed(false)
      return
    }

    if (!hasManualToggle) {
      setIsCollapsed(true)
    }
  }, [canCollapse, isAnimating, hasManualToggle])

  if (!safeContent) return null

  const previewText = visibleContent.length > COLLAPSED_PREVIEW_LENGTH
    ? `${visibleContent.slice(0, COLLAPSED_PREVIEW_LENGTH)}...`
    : visibleContent
  const renderText = isCollapsed ? previewText : visibleContent

  return (
    <div className="mb-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
      <div className="mb-1 flex items-center justify-between">
        <div className="text-xs font-medium text-amber-700">思考过程</div>
        <div className="flex items-center gap-2">
          {Boolean(showPendingAnswer) && (
            <div className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[11px] text-amber-800">
              <Loader2 className="h-3 w-3 animate-spin" />
              <span>{toText(pendingAnswerText, '正在查询数据，请稍等...')}</span>
            </div>
          )}
          {canCollapse && (
            <button
              type="button"
              className="inline-flex items-center gap-1 text-xs text-amber-700 hover:text-amber-900"
              onClick={() => {
                setHasManualToggle(true)
                setIsCollapsed(prev => !prev)
              }}
            >
              {isCollapsed ? (
                <>
                  展开
                  <ChevronDown className="h-3 w-3" />
                </>
              ) : (
                <>
                  收起
                  <ChevronUp className="h-3 w-3" />
                </>
              )}
            </button>
          )}
        </div>
      </div>
      <div className="whitespace-pre-wrap text-sm leading-6 text-amber-900">
        {renderText}
      </div>
    </div>
  )
}

const normalizeTypingMessages = (rawMessages: unknown): string[] => {
  if (!rawMessages || !Array.isArray(rawMessages)) return []
  return Array.from(new Set(
    rawMessages
      .map(item => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean)
  ))
}

const TypingIndicator = ({ customMessages = [] }: { customMessages?: string[] }) => {
  const [elapsed, setElapsed] = useState(0)

  useEffect(() => {
    const startTime = Date.now()
    const timer = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startTime) / 1000))
    }, 1000)

    return () => clearInterval(timer)
  }, [])

  const getStatusText = () => {
    const messages = normalizeTypingMessages(customMessages)
    const finalMessages = messages.length > 0 ? messages : DEFAULT_TYPING_MESSAGES
    const index = Math.floor(elapsed / 6) % finalMessages.length
    return finalMessages[index]
  }

  return (
    <div className="flex items-center space-x-1 p-3">
      <div className="flex space-x-1">
        <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></div>
        <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></div>
        <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></div>
      </div>
      <div className="flex flex-col ml-2">
        <span className="text-xs text-slate-400">{getStatusText()}</span>
        {elapsed > 5 && (
          <span className="text-xs text-slate-500">已等待 {elapsed} 秒</span>
        )}
      </div>
    </div>
  )
}

// JSON响应渲染组件
const JsonResponseRenderer: React.FC<{ content: string, agentConfig?: any, attachments?: FileAttachment[] }> = ({
  content,
  agentConfig,
  attachments
}) => {
  const parsedResponse = parseJsonResponse(content)

  if (!parsedResponse.isJsonResponse) {
    // 如果不是JSON格式，使用普通的Markdown渲染
    return <EnhancedMessageContent content={content} agentConfig={agentConfig} attachments={attachments} />
  }

  const { action, content: actionInput } = parsedResponse

  return (
    <div className="space-y-3">
      {/* 显示Action类型 */}
      <div className="flex items-center space-x-2 text-sm mb-3">
        <div className="px-3 py-1 bg-gradient-to-r from-blue-500 to-purple-600 text-white rounded-full font-medium text-xs">
          🤖 {action}
        </div>
        <span className="text-gray-500">智能体响应</span>
      </div>

      {/* 渲染Action Input内容 - 特别优化代码块显示 */}
      <div className="bg-gradient-to-r from-blue-50 to-purple-50 border-l-4 border-blue-400 rounded-r-lg p-4">
        <EnhancedMessageContent
          content={actionInput}
          agentConfig={agentConfig}
          attachments={attachments}
        />
      </div>

      {/* 可选：显示原始JSON（调试用） */}
      {process.env.NODE_ENV === 'development' && (
        <details className="text-xs text-gray-500 mt-2">
          <summary className="cursor-pointer hover:text-gray-700 select-none">🔍 查看原始JSON</summary>
          <pre className="mt-2 p-3 bg-gray-100 rounded-lg text-xs overflow-auto border">
            {JSON.stringify(parsedResponse.originalJson, null, 2)}
          </pre>
        </details>
      )}
    </div>
  )
}

// 解析JSON格式的回复内容
const parseJsonResponse = (content: string) => {
  const trimmedContent = content.trim()
  const looksLikeJson = trimmedContent.startsWith('{') || trimmedContent.startsWith('[')
  const isDev = process.env.NODE_ENV === 'development'

  // 明显不是 JSON 形态的文本，直接跳过解析，避免控制台噪音
  if (!looksLikeJson) {
    return { isJsonResponse: false, content }
  }

  try {
    // 尝试解析JSON
    const parsed = JSON.parse(trimmedContent)

    if (isDev) {
      console.log('[parseJsonResponse] 解析结果:', parsed)
    }

    // 检查是否是action格式
    if (parsed.action && parsed.action_input) {
      if (isDev) {
        console.log('[parseJsonResponse] 检测到JSON格式回复:', {
          action: parsed.action,
          contentLength: parsed.action_input.length
        })
      }

      return {
        isJsonResponse: true,
        action: parsed.action,
        content: parsed.action_input,
        originalJson: parsed
      }
    }

    return { isJsonResponse: false, content }
  } catch (error) {
    // 仅在开发环境提示解析异常，避免生产环境刷屏
    if (isDev) {
      console.warn('[parseJsonResponse] JSON解析失败，已回退为普通文本', error)
    }
    return { isJsonResponse: false, content }
  }
}

// 提取下载链接的函数 - 支持DIFY格式的URL
const extractFileLinks = (content: string) => {
  const fileExtensions = ['doc', 'docx', 'pdf', 'xlsx', 'xls', 'ppt', 'pptx', 'mp4', 'mp3', 'wav', 'avi', 'mov', 'zip', 'rar', '7z', 'txt', 'csv', 'json', 'xml', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg']

  // 匹配HTTP链接（包括DIFY带签名的URL）
  const urlRegex = new RegExp(`https?://[^\\s]+\\.(${fileExtensions.join('|')})(?:\\?[^\\s]*)?(?:[^\\w]|$)`, 'gi')
  const matches = content.match(urlRegex) || []

  return matches.map(url => {
    // 清理URL末尾的标点符号，但保留查询参数
    const cleanUrl = url.replace(/[.,;!?)]$/, '')

    // 从URL中提取文件名（去掉查询参数）
    const urlWithoutQuery = cleanUrl.split('?')[0]
    const extension = urlWithoutQuery.split('.').pop()?.toLowerCase() || ''
    const fileName = urlWithoutQuery.split('/').pop() || 'Unknown File'

    // 根据扩展名确定MIME类型
    let fileType = 'application/octet-stream'
    if (['doc'].includes(extension)) {
      fileType = 'application/msword'
    } else if (['docx'].includes(extension)) {
      fileType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    } else if (['pdf'].includes(extension)) {
      fileType = 'application/pdf'
    } else if (['txt'].includes(extension)) {
      fileType = 'text/plain'
    } else if (['xlsx'].includes(extension)) {
      fileType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    } else if (['xls'].includes(extension)) {
      fileType = 'application/vnd.ms-excel'
    } else if (['csv'].includes(extension)) {
      fileType = 'text/csv'
    } else if (['ppt'].includes(extension)) {
      fileType = 'application/vnd.ms-powerpoint'
    } else if (['pptx'].includes(extension)) {
      fileType = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    } else if (['mp4'].includes(extension)) {
      fileType = 'video/mp4'
    } else if (['avi'].includes(extension)) {
      fileType = 'video/avi'
    } else if (['mov'].includes(extension)) {
      fileType = 'video/quicktime'
    } else if (['mp3'].includes(extension)) {
      fileType = 'audio/mpeg'
    } else if (['wav'].includes(extension)) {
      fileType = 'audio/wav'
    } else if (['zip'].includes(extension)) {
      fileType = 'application/zip'
    } else if (['rar'].includes(extension)) {
      fileType = 'application/x-rar-compressed'
    } else if (['7z'].includes(extension)) {
      fileType = 'application/x-7z-compressed'
    } else if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(extension)) {
      fileType = `image/${extension === 'jpg' ? 'jpeg' : extension}`
    } else if (['svg'].includes(extension)) {
      fileType = 'image/svg+xml'
    }

    return {
      id: nanoid(),
      url: cleanUrl,
      name: fileName,
      type: fileType,
      size: 0, // 未知大小设为0
      downloadUrl: cleanUrl // DIFY的URL可以直接使用
    }
  })
}

// 增强的消息内容组件，支持代码块复制
interface EnhancedMessageContentProps {
  content: string
  agentConfig?: AgentConfig
  attachments?: FileAttachment[]
}

const EnhancedMessageContent: React.FC<EnhancedMessageContentProps> = ({ content, agentConfig, attachments = [] }) => {
  const [copiedStates, setCopiedStates] = useState<{[key: string]: boolean}>({})
  const contentRef = useRef<HTMLDivElement>(null)

  // 确保content是字符串
  const safeContent = toText(content, '')

  // 复制代码到剪贴板
  const copyToClipboard = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedStates(prev => ({ ...prev, [id]: true }))
      toast.success('代码已复制到剪贴板')
      setTimeout(() => {
        setCopiedStates(prev => ({ ...prev, [id]: false }))
      }, 2000)
    } catch (err) {
      console.error('复制失败:', err)
      toast.error('复制失败')
    }
  }

  // 处理代码块，添加复制按钮
  const processCodeBlocks = (htmlContent: string) => {
    return htmlContent.replace(
      /<pre><code([^>]*)>([\s\S]*?)<\/code><\/pre>/g,
      (match, attributes, codeContent) => {
        const codeId = nanoid()
        const decodedContent = codeContent
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&amp;/g, '&')
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")

        return `
          <div class="code-block-container">
            <button
              class="copy-button ${copiedStates[codeId] ? 'copied' : ''}"
              onclick="window.copyCode('${codeId}', \`${decodedContent.replace(/`/g, '\\`')}\`)"
              title="复制代码"
            >
              ${copiedStates[codeId] ? '已复制' : '复制'}
            </button>
            <pre><code${attributes}>${codeContent}</code></pre>
          </div>
        `
      }
    )
  }

  useEffect(() => {
    // 将复制函数暴露到全局，供按钮调用
    ;(window as any).copyCode = copyToClipboard
  }, [])

  // 自定义渲染器，处理Dify的相对路径图片URL
  const renderer = new marked.Renderer()

  // 重写图片渲染逻辑
  renderer.image = ({ href, title, text }: { href: string; title: string | null; text: string }) => {
    // 检查这个图片URL是否已经作为附件存在，如果是则不在Markdown中显示
    const existsAsAttachment = attachments.some(att => {
      if (!att.url) return false

      // 提取URL的基础部分（去掉查询参数）
      const hrefBase = href.split('?')[0]
      const attUrlBase = att.url.split('?')[0]

      return (
        att.url === href ||
        attUrlBase === hrefBase ||
        (href.includes('/files/tools/') && att.url.includes(hrefBase)) ||
        (att.url.includes('/files/tools/') && hrefBase.includes('/files/tools/') &&
         hrefBase.split('/').pop() === attUrlBase.split('/').pop()) // 比较文件名
      )
    })

    if (existsAsAttachment) {
      return '' // 不渲染，避免双重显示
    }

    let imageSrc = href

    // 如果是Dify的相对路径图片，转换为代理URL
    if (href.startsWith('/files/tools/') || href.startsWith('/files/')) {
      // 使用传入的agentConfig，去掉/v1后缀得到基础URL
      if (agentConfig?.difyUrl) {
        const difyBaseUrl = agentConfig.difyUrl.replace(/\/v1$/, '')
        const fullImageUrl = `${difyBaseUrl}${href}`
        // 使用代理访问图片，避免认证问题，并传递API Key
        imageSrc = `/api/proxy-image?url=${encodeURIComponent(fullImageUrl)}&apiKey=${encodeURIComponent(agentConfig.difyKey || '')}`
      }
    }

    return `<img src="${imageSrc}" alt="${text}" title="${title || ''}" style="max-width: 400px; max-height: 300px; border-radius: 8px; cursor: pointer;" onclick="window.open('${imageSrc}', '_blank')" />`
  }

  // 重写链接渲染逻辑，处理Dify的图片下载链接
  renderer.link = ({ href, title, tokens }: any) => {
    const text = tokens[0]?.raw || href
    let linkHref = href

    // 如果是Dify的图片文件链接，检查是否已作为附件存在
    if (href.startsWith('/files/tools/') && (href.endsWith('.png') || href.endsWith('.jpg') || href.endsWith('.jpeg') || href.endsWith('.gif') || href.endsWith('.webp'))) {
      // 检查这个图片链接是否已经作为附件存在
      const existsAsAttachment = attachments.some(att => {
        if (!att.url) return false
        const hrefBase = href.split('?')[0]
        const attUrlBase = att.url.split('?')[0]
        return attUrlBase === hrefBase ||
               (hrefBase.includes('/files/tools/') && attUrlBase.includes('/files/tools/') &&
                hrefBase.split('/').pop() === attUrlBase.split('/').pop())
      })

      if (existsAsAttachment) {
        return '' // 不渲染，避免重复显示
      }
    }

    // 普通链接处理
    return `<a href="${linkHref}" target="_blank" rel="noopener noreferrer" style="color: #60a5fa; text-decoration: underline;">${text}</a>`
  }

  return (
    <div>
      <div
        ref={contentRef}
        className="message-content"
        style={{
          maxWidth: '100%',
          wordWrap: 'break-word',
          overflowWrap: 'break-word'
        }}
        dangerouslySetInnerHTML={{
          __html: safeContent ? marked.parse(safeContent, {
            breaks: true,
            gfm: true,
            async: false,
            renderer: renderer
          }) as string : ''
        }}
      />

      {/* 渲染附件 */}
      {attachments && attachments.length > 0 && (
        <div className="mt-3 space-y-2">
          {attachments.map((attachment) => (
            <AttachmentRenderer
              key={attachment.id}
              attachment={attachment}
              isStreamingComplete={true}
              agentConfig={agentConfig}
            />
          ))}
        </div>
      )}
    </div>
  )
}

// 附件接口
interface FileAttachment {
  id: string
  name: string
  type: string
  size: number
  url?: string
  base64Data?: string
  uploadFileId?: string
  source: 'user' | 'agent' // 区分用户上传还是Agent生成
}

// 附件渲染组件
interface AttachmentRendererProps {
  attachment: FileAttachment
  isStreamingComplete?: boolean
  agentConfig?: any
}

const AttachmentRenderer: React.FC<AttachmentRendererProps> = ({
  attachment,
  isStreamingComplete = true,
  agentConfig
}) => {
  // 支持两种格式：MIME类型 (image/png) 和 Dify 类型 (image)
  const isImage = attachment.type.startsWith('image/') || attachment.type === 'image'
  const isDocument = [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/plain',
    'text/markdown',
    'text/html',
    'text/csv',
    'application/xml',
    'application/epub+zip'
  ].includes(attachment.type)
  const isVideo = attachment.type.startsWith('video/')
  const isAudio = attachment.type.startsWith('audio/')

  // 用户上传的附件
  if (attachment.source === 'user') {
    if (isImage) {
      // 用户上传的图片：直接显示
      let imageSrc: string | undefined = undefined;

      if (attachment.base64Data) {
        imageSrc = attachment.base64Data;
      } else if (attachment.url) {
        // 检查是否需要代理（内网地址或特定域名）
        if (attachment.url.includes('192.144.232.60') ||
            attachment.url.includes('localhost') ||
            attachment.url.includes('127.0.0.1') ||
            attachment.url.includes('10.') ||
            attachment.url.includes('172.') ||
            attachment.url.includes('192.168.')) {
          imageSrc = `/api/proxy-image?url=${encodeURIComponent(attachment.url)}`;
        } else {
          imageSrc = attachment.url;
        }
      }

      if (!imageSrc) return null

      return (
        <div className="relative group">
          <img
            src={imageSrc}
            alt={attachment.name}
            className="max-w-48 max-h-32 rounded-lg border border-slate-600/30 cursor-pointer hover:border-blue-400/50 transition-colors"
            onError={(e) => {
              console.error(`[AttachmentRenderer] 图片加载失败: ${attachment.name}`, {
                originalUrl: attachment.url,
                proxiedUrl: imageSrc,
                error: e
              });
              // 如果代理失败，尝试直接访问原始URL
              if (imageSrc?.includes('/api/proxy-image') && attachment.url) {
                (e.target as HTMLImageElement).src = attachment.url;
              }
            }}
            onClick={() => {
              const newWindow = window.open('', '_blank')
              if (newWindow) {
                newWindow.document.write(`
                  <html>
                    <head><title>${attachment.name}</title></head>
                    <body style="margin:0;background:#000;display:flex;align-items:center;justify-content:center;min-height:100vh;">
                      <img src="${imageSrc}" style="max-width:100%;max-height:100%;object-fit:contain;" alt="${attachment.name}">
                    </body>
                  </html>
                `)
              }
            }}
          />
          <div className="absolute bottom-2 left-2 bg-black/70 text-white text-xs px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity">
            {attachment.name} • {(attachment.size / 1024).toFixed(1)}KB
          </div>
        </div>
      )
    } else {
      // 用户上传的其他文件：显示 FileCard
      return <FileCard attachment={attachment} />
    }
  }

  // Agent 生成的附件
  if (attachment.source === 'agent') {
    if (isImage) {
      // Agent 生成的图片：显示图片 + 流式完成后显示 FileCard
      let imageSrc: string | undefined = undefined;

      console.log('[AttachmentRenderer] 处理Agent图片:', {
        attachmentName: attachment.name,
        attachmentUrl: attachment.url,
        attachmentUrlType: typeof attachment.url,
        attachmentUrlLength: attachment.url?.length,
        hasBase64: !!attachment.base64Data,
        hasQueryParams: attachment.url?.includes('?'),
        queryParams: attachment.url?.split('?')[1],
        agentConfigExists: !!agentConfig,
        difyKey: agentConfig?.difyKey ? `${agentConfig.difyKey.substring(0, 8)}...` : 'none'
      })

      if (attachment.base64Data) {
        imageSrc = attachment.base64Data;
      } else if (attachment.url) {
        // 检查是否需要代理（内网地址或特定域名）
        if (attachment.url.includes('192.144.232.60') ||
            attachment.url.includes('43.139.167.250') ||
            attachment.url.includes('localhost') ||
            attachment.url.includes('127.0.0.1') ||
            attachment.url.includes('10.') ||
            attachment.url.includes('172.') ||
            attachment.url.includes('192.168.') ||
            attachment.url.includes('/files/tools/')) {

          // 如果是相对路径，转换为完整URL
          let fullUrl = attachment.url
          if (attachment.url.startsWith('/files/tools/') && agentConfig?.difyUrl) {
            const difyBaseUrl = agentConfig.difyUrl.replace(/\/v1$/, '')
            fullUrl = `${difyBaseUrl}${attachment.url}`
            console.log('[AttachmentRenderer] 转换相对路径为完整URL:', {
              original: attachment.url,
              fullUrl: fullUrl
            })
          }

          // 对于带签名的Dify URL，需要传递API Key
          const apiKeyParam = agentConfig?.difyKey ? `&apiKey=${encodeURIComponent(agentConfig.difyKey)}` : ''
          imageSrc = `/api/proxy-image?url=${encodeURIComponent(fullUrl)}${apiKeyParam}`;
          console.log('[AttachmentRenderer] 使用代理访问Dify图片:', {
            originalUrl: attachment.url,
            fullUrl: fullUrl,
            encodedUrl: encodeURIComponent(fullUrl),
            proxyUrl: imageSrc,
            hasApiKey: !!agentConfig?.difyKey,
            fullUrlLength: fullUrl?.length,
            fullUrlHasQuery: fullUrl?.includes('?')
          })
        } else {
          // 对于相对路径的Dify图片，也需要代理访问
          if (attachment.url && attachment.url.startsWith('/files/')) {
            // 转换为完整URL
            let fullUrl = attachment.url
            if (agentConfig?.difyUrl) {
              const difyBaseUrl = agentConfig.difyUrl.replace(/\/v1$/, '')
              fullUrl = `${difyBaseUrl}${attachment.url}`
            }

            // 使用代理访问
            const apiKeyParam = agentConfig?.difyKey ? `&apiKey=${encodeURIComponent(agentConfig.difyKey)}` : ''
            imageSrc = `/api/proxy-image?url=${encodeURIComponent(fullUrl)}${apiKeyParam}`;
            console.log('[AttachmentRenderer] 相对路径Dify图片使用代理:', {
              originalUrl: attachment.url,
              fullUrl: fullUrl,
              proxyUrl: imageSrc
            })
          } else {
            imageSrc = attachment.url;
            console.log('[AttachmentRenderer] 直接访问外网图片:', imageSrc)
          }
        }
      }

      if (!imageSrc) return <FileCard attachment={attachment} />

      return (
        <div className="space-y-2">
          <div className="relative group">
            <img
              src={imageSrc}
              alt={attachment.name}
              className="max-w-48 max-h-32 rounded-lg border border-slate-600/30 cursor-pointer hover:border-blue-400/50 transition-colors"
              onError={(e) => {
                console.error(`[AttachmentRenderer] Agent图片加载失败: ${attachment.name}`, {
                  originalUrl: attachment.url,
                  proxiedUrl: imageSrc,
                  error: e
                });
                // 如果代理失败，尝试直接访问原始URL
                if (imageSrc?.includes('/api/proxy-image') && attachment.url) {
                  (e.target as HTMLImageElement).src = attachment.url;
                }
              }}
              onClick={() => {
                const newWindow = window.open('', '_blank')
                if (newWindow) {
                  newWindow.document.write(`
                    <html>
                      <head><title>${attachment.name}</title></head>
                      <body style="margin:0;background:#000;display:flex;align-items:center;justify-content:center;min-height:100vh;">
                        <img src="${imageSrc}" style="max-width:100%;max-height:100%;object-fit:contain;" alt="${attachment.name}">
                      </body>
                    </html>
                  `)
                }
              }}
            />
            <div className="absolute bottom-2 left-2 bg-black/70 text-white text-xs px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity">
              {attachment.name} • {(attachment.size / 1024).toFixed(1)}KB
              <br />
              <span className="text-xs text-gray-300">原始: {attachment.url?.substring(0, 50)}...</span>
              <br />
              <span className="text-xs text-gray-300">代理: {imageSrc?.substring(0, 50)}...</span>
            </div>
          </div>
          {isStreamingComplete && <FileCard attachment={attachment} />}
        </div>
      )
    } else {
      // Agent 生成的其他所有文件（文档、视频、音频、未知类型）：直接显示 FileCard
      return <FileCard attachment={attachment} />
    }
  }

  // 如果没有source标识，默认显示FileCard
  return <FileCard attachment={attachment} />
}

// 基础接口定义
interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  thinkingContent?: string
  shouldAnimateThinking?: boolean
  timestamp: number
  isStreaming?: boolean
  attachments?: FileAttachment[]
  hasError?: boolean
}

interface ChatSession {
  id: string
  title: string
  messages: Message[]
  lastUpdate: Date
  conversationId?: string
  difyConversationId?: string
  isHistory?: boolean
  agentName?: string
  agentAvatar?: string
  originalCreatedAt?: string  // 保存原始创建时间，用于历史会话日期分组
}

interface DifyHistoryConversation {
  id: string
  name: string
  created_at: string
  inputs: any
}

interface HistoryCache {
  conversations: DifyHistoryConversation[]
  lastFetch: number
  hasMore: boolean
  lastId?: string
}

interface MessageCache {
  [conversationId: string]: {
    messages: Message[]
    lastFetch: number
    isComplete: boolean
  }
}

interface AgentConfig {
  difyUrl: string
  difyKey: string
  userId: string
  loadingMessages?: string[]
  enableThinking?: boolean
  thinkTokensPerSecond?: number
  userAvatar?: string
  agentAvatar?: string
}

// ==================== 日期分组工具函数 ====================
const getDateGroup = (timestamp: number | string): string => {
  const now = new Date()
  let ts = typeof timestamp === 'string' ? parseInt(timestamp) : timestamp

  // 处理秒级时间戳（转换为毫秒）
  if (ts < 10000000000) {
    ts = ts * 1000
  }

  const date = new Date(ts)
  if (isNaN(date.getTime())) return '更早'

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000)
  const weekAgo = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000)
  const monthAgo = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000)

  if (date >= today) return '今天'
  if (date >= yesterday) return '昨天'
  if (date >= weekAgo) return '最近7天'
  if (date >= monthAgo) return '最近30天'
  return '更早'
}

interface DateGroupedConversations {
  [key: string]: DifyHistoryConversation[]
}

const groupConversationsByDate = (conversations: DifyHistoryConversation[]): DateGroupedConversations => {
  const groups: DateGroupedConversations = {}
  const order = ['今天', '昨天', '最近7天', '最近30天', '更早']

  conversations.forEach(conv => {
    const group = getDateGroup(conv.created_at)
    if (!groups[group]) {
      groups[group] = []
    }
    groups[group].push(conv)
  })

  // 按定义的顺序返回，并对每个分组内的对话按时间排序（最新的在前）
  const orderedGroups: DateGroupedConversations = {}
  order.forEach(key => {
    if (groups[key]) {
      // 按created_at降序排序，确保无论对话是否已加载，顺序都一致
      orderedGroups[key] = groups[key].sort((a, b) => {
        let timeA = Number(a.created_at) || 0
        let timeB = Number(b.created_at) || 0
        // 如果是秒级时间戳，转换为毫秒级以便比较
        if (timeA < 10000000000) timeA = timeA * 1000
        if (timeB < 10000000000) timeB = timeB * 1000
        return timeB - timeA  // 降序，最新的在前
      })
    }
  })

  return orderedGroups
}
// ==================== 日期分组工具函数结束 ====================

interface EnhancedChatWithSidebarProps {
  agentName: string
  agentAvatar?: string
  onBack: () => void
  initialMessages?: Message[]
  sessionTitle?: string
  agentConfig?: AgentConfig
}

export default function EnhancedChatWithSidebar({
  agentName,
  agentAvatar,
  onBack,
  initialMessages,
  sessionTitle,
  agentConfig
}: EnhancedChatWithSidebarProps) {
  // 确保 agentName 始终是字符串 - 使用toText终极保护
  const safeAgentName = toText(agentName, 'AI助手')
  // 基础状态
  const [sessions, setSessions] = useState<ChatSession[]>([{
    id: 'default',
    title: '新对话',
    messages: [],
    lastUpdate: new Date()
  }])
  
  const [currentSessionId, setCurrentSessionId] = useState('default')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [input, setInput] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [isStreaming, setIsStreaming] = useState(false)
  const [requestStartTime, setRequestStartTime] = useState<number | null>(null)
  const [attachments, setAttachments] = useState<FileAttachment[]>([])
  const [isUploading, setIsUploading] = useState(false)
  const isThinkingEnabled = Boolean(agentConfig?.enableThinking)
  const thinkSpeedTps = clampThinkSpeed(Number(agentConfig?.thinkTokensPerSecond ?? DEFAULT_THINK_SPEED_TPS))

  // 监控请求时间，提供用户反馈
  useEffect(() => {
    if (!requestStartTime || !isStreaming) return

    const checkTimeout = () => {
      const elapsed = Date.now() - requestStartTime

      // 如果超过3分钟还没有响应，给用户一个提示
      if (elapsed > 180000) {
        console.warn('[EnhancedChat] 请求时间过长:', elapsed / 1000, '秒')
        // 可以在这里添加用户提示逻辑
      }
    }

    const timer = setInterval(checkTimeout, 5000) // 每5秒检查一次
    return () => clearInterval(timer)
  }, [requestStartTime, isStreaming])

  // 历史对话管理
  const [historyConversations, setHistoryConversations] = useState<DifyHistoryConversation[]>([])
  const [isLoadingHistory, setIsLoadingHistory] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [hasMoreHistory, setHasMoreHistory] = useState(true)

  // 重命名功能状态
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null)
  const [editingTitle, setEditingTitle] = useState('')

  // 对话操作相关状态
  const [renamingHistoryId, setRenamingHistoryId] = useState<string | null>(null)
  const [renamingHistoryTitle, setRenamingHistoryTitle] = useState('')

  // 本地缓存管理
  const historyCacheRef = useRef<HistoryCache>({
    conversations: [],
    lastFetch: 0,
    hasMore: true
  })
  const messageCacheRef = useRef<MessageCache>({})

  const messagesEndRef = useRef<HTMLDivElement>(null)
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const difyClientRef = useRef<EnhancedDifyClient | null>(null)

  // 智能滚动状态：检测用户是否正在查看历史消息
  const [isUserScrolling, setIsUserScrolling] = useState(false)
  const [showScrollToBottom, setShowScrollToBottom] = useState(false)
  const isNearBottomRef = useRef(true)

  const currentSession = sessions.find(s => s.id === currentSessionId)
  const actualAgentAvatar = agentConfig?.agentAvatar || agentAvatar
  const actualUserAvatar = agentConfig?.userAvatar

  // 调试用户头像
  useEffect(() => {
    console.log('用户头像调试:', {
      userAvatar: agentConfig?.userAvatar,
      actualUserAvatar,
      agentConfig
    })
  }, [agentConfig?.userAvatar, actualUserAvatar])

  // 文件上传处理
  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files
    if (!files || files.length === 0) return

    if (!agentConfig?.difyUrl || !agentConfig?.difyKey || !agentConfig?.userId) {
      toast.error('Agent 配置不完整，无法上传文件')
      return
    }

    setIsUploading(true)
    const newAttachments: FileAttachment[] = []

    for (const file of Array.from(files)) {
      try {
        console.log(`[FileUpload] 开始上传文件: ${file.name}`)

        // 验证文件类型 - 根据 Dify API 文档支持的类型
        const allowedTypes = [
          // 图片类型
          'image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp', 'image/svg+xml',
          // 文档类型
          'application/pdf', 'text/plain', 'text/markdown', 'text/html',
          'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'text/csv', 'message/rfc822', 'application/vnd.ms-outlook',
          'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          'application/xml', 'application/epub+zip',
          // 音频类型
          'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/webm', 'audio/amr',
          // 视频类型
          'video/mp4', 'video/quicktime', 'video/mpeg', 'video/x-msvideo'
        ];

        if (!allowedTypes.includes(file.type)) {
          throw new Error(`不支持的文件类型: ${file.type}。支持的类型包括图片、文档、音频和视频文件。`)
        }

        // 验证文件大小 (10MB)
        const maxSize = 10 * 1024 * 1024
        if (file.size > maxSize) {
          throw new Error('文件大小超过限制 (10MB)')
        }

        // 统一上传到 Dify（支持图片和文档）
        const formData = new FormData()
        formData.append('file', file)
        formData.append('user', agentConfig.userId)
        formData.append('difyUrl', agentConfig.difyUrl)
        formData.append('difyKey', agentConfig.difyKey)

        console.log(`[FileUpload] 上传文件到 Dify:`, {
          fileName: file.name,
          fileType: file.type,
          fileSize: file.size,
          difyUrl: agentConfig.difyUrl
        })

        const response = await fetch('/api/dify/files/upload', {
          method: 'POST',
          body: formData,
        })

        if (!response.ok) {
          const errorData = await response.json()
          throw new Error(errorData.error || `上传失败: ${response.status}`)
        }

        const result = await response.json()
        console.log(`[FileUpload] 文件上传成功:`, result)

        // 为图片文件生成base64数据作为备用
        let base64Data: string | undefined = undefined
        if (file.type.startsWith('image/')) {
          try {
            base64Data = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader()
              reader.onload = () => resolve(reader.result as string)
              reader.onerror = reject
              reader.readAsDataURL(file)
            })
            console.log(`[FileUpload] 生成图片base64数据成功: ${file.name}`)
          } catch (error) {
            console.warn(`[FileUpload] 生成base64数据失败: ${file.name}`, error)
          }
        }

        const attachment: FileAttachment = {
          id: result.id || nanoid(),
          name: file.name,
          type: file.type,
          size: file.size,
          url: result.url,
          uploadFileId: result.id,
          base64Data, // 添加base64数据
          source: 'user' // 标记为用户上传
        }
        newAttachments.push(attachment)

      } catch (error) {
        console.error(`[FileUpload] 文件处理失败:`, error)
        toast.error(`文件 ${file.name} 上传失败: ${error instanceof Error ? error.message : '未知错误'}`)
      }
    }

    if (newAttachments.length > 0) {
      setAttachments(prev => [...prev, ...newAttachments])
      toast.success(`成功上传 ${newAttachments.length} 个文件`)
    }

    setIsUploading(false)
    event.target.value = ''
  }

  const removeAttachment = (id: string) => {
    setAttachments(prev => prev.filter(att => att.id !== id))
  }

  // 获取历史对话列表
  const fetchHistoryConversations = useCallback(async (forceRefresh = false, loadMore = false) => {
    if (!agentConfig?.difyUrl || !agentConfig?.difyKey || isLoadingHistory) {
      return
    }

    // 检查缓存（5分钟有效期）
    const now = Date.now()
    const cacheValid = (now - historyCacheRef.current.lastFetch) < 5 * 60 * 1000

    if (!forceRefresh && !loadMore && cacheValid && historyCacheRef.current.conversations.length > 0) {
      setHistoryConversations(historyCacheRef.current.conversations)
      setHasMoreHistory(historyCacheRef.current.hasMore)
      return
    }

    try {
      setIsLoadingHistory(true)
      setHistoryError(null)

      // 构建 API URL，支持分页
      let apiUrl = `${agentConfig.difyUrl}/conversations?user=${agentConfig.userId || 'default-user'}&limit=20`

      // 如果是加载更多，使用上次的 last_id
      if (loadMore && historyCacheRef.current.lastId) {
        apiUrl += `&last_id=${historyCacheRef.current.lastId}`
      }

      console.log('[EnhancedChat] 请求URL:', apiUrl)

      // 创建超时控制
      const timeoutController = new AbortController()
      const timeoutId = setTimeout(() => {
        timeoutController.abort()
      }, 300000) // 300秒超时

      try {
        // 调用 Dify API 获取历史对话
        const response = await fetch(apiUrl, {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${agentConfig.difyKey}`,
            'Content-Type': 'application/json'
          },
          signal: timeoutController.signal
        })

        clearTimeout(timeoutId)

        console.log('[EnhancedChat] API响应状态:', response.status, response.statusText)

      if (response.ok) {
        const data = await response.json()
        const newConversations = data.data || []
        const hasMore = data.has_more || false

        let allConversations: DifyHistoryConversation[]
        if (loadMore) {
          // 加载更多：追加到现有列表
          allConversations = [...historyCacheRef.current.conversations, ...newConversations]
        } else {
          // 首次加载或刷新：替换列表
          allConversations = newConversations
        }

        // 更新缓存
        historyCacheRef.current = {
          conversations: allConversations,
          lastFetch: now,
          hasMore,
          lastId: newConversations.length > 0 ? newConversations[newConversations.length - 1].id : undefined
        }

        setHistoryConversations(allConversations)
        setHasMoreHistory(hasMore)

      } else {
        const errorText = await response.text()
        console.error('[EnhancedChat] 获取历史对话失败:', {
          status: response.status,
          statusText: response.statusText,
          errorText
        })

        // API 不可用就设置空数组
        if (!loadMore) {
          setHistoryConversations([])
          setHasMoreHistory(false)
        }
        throw new Error(`获取历史对话失败: ${response.status} ${response.statusText}`)
      }
    } catch (fetchError) {
      clearTimeout(timeoutId)
      throw fetchError
    }
  } catch (error) {
    console.error('[EnhancedChat] 获取历史对话异常:', error)

    // 网络错误或超时
    if (!loadMore) {
      setHistoryConversations([])
      setHasMoreHistory(false)
    }

    let errorMessage = '获取历史对话失败'
    if (error instanceof Error) {
      if (error.name === 'AbortError') {
        errorMessage = '请求超时 - 可能是网络问题或API不可用'
      } else if (error.name === 'TypeError') {
        errorMessage = '网络错误 - 请检查API地址是否正确'
      } else {
        errorMessage = error.message
      }
    }
    setHistoryError(errorMessage)
  } finally {
    setIsLoadingHistory(false)
    console.log('[EnhancedChat] 历史对话获取完成')
  }
  }, [agentConfig?.difyUrl, agentConfig?.difyKey, agentConfig?.userId])

  // 创建新会话
  const createNewSession = () => {
    // 检查是否已存在空的新对话（非历史对话且没有消息）
    const existingEmptySession = sessions.find(s => !s.isHistory && s.messages.length === 0)

    if (existingEmptySession) {
      // 如果已存在空对话，直接跳转到该对话
      if (currentSessionId !== existingEmptySession.id) {
        setCurrentSessionId(existingEmptySession.id)
        // 重置DifyClient的conversation_id
        if (difyClientRef.current) {
          difyClientRef.current.setConversationId(null)
        }
        setInput('')
        setAttachments([])
        toast.info('已跳转到新对话')
      } else {
        toast.info('当前已是新对话，请直接开始聊天')
      }
      return
    }

    const newSession: ChatSession = {
      id: nanoid(),
      title: '新对话',
      messages: [],
      lastUpdate: new Date(),
      conversationId: '' // 新会话没有conversation_id
    }

    // 重置DifyClient的conversation_id，确保新会话独立
    if (difyClientRef.current) {
      difyClientRef.current.setConversationId(null)
    }

    setSessions(prev => [newSession, ...prev])
    setCurrentSessionId(newSession.id)
    setInput('')
    setAttachments([])
  }

  // 加载历史对话的消息（支持缓存）
  const loadHistoryConversation = useCallback(async (historyConv: DifyHistoryConversation) => {
    if (!agentConfig?.difyUrl || !agentConfig?.difyKey) return

    try {
      setIsLoadingHistory(true)
      console.log('[EnhancedChat] 加载历史对话:', historyConv.id)

      // 检查是否已经加载过这个历史对话
      const existingSession = sessions.find(session =>
        session.difyConversationId === historyConv.id
      )

      if (existingSession) {
        console.log('[EnhancedChat] 历史对话已存在，直接切换:', existingSession.id)
        setCurrentSessionId(existingSession.id)
        return
      }

      // 检查消息缓存（10分钟有效期）
      const now = Date.now()
      const messageCache = messageCacheRef.current[historyConv.id]
      const cacheValid = messageCache && (now - messageCache.lastFetch) < 10 * 60 * 1000

      let convertedMessages: Message[] = []

      if (cacheValid && messageCache.isComplete) {
        convertedMessages = messageCache.messages
      } else {
        console.log('[EnhancedChat] 从API获取历史消息:', historyConv.id)

        // 创建超时控制
        const timeoutController = new AbortController()
        const timeoutId = setTimeout(() => {
          timeoutController.abort()
        }, 300000) // 300秒超时（历史消息可能较多）

        try {
          // 获取历史消息 - 使用正确的DIFY API路径
          const response = await fetch(`${agentConfig.difyUrl}/messages?conversation_id=${historyConv.id}&user=${agentConfig.userId}&limit=100`, {
            headers: {
              'Authorization': `Bearer ${agentConfig.difyKey}`,
              'Content-Type': 'application/json'
            },
            signal: timeoutController.signal
          })

          clearTimeout(timeoutId)

          if (response.ok) {
          const data = await response.json()
          const messages = data.data || []

          // 转换 Dify 消息格式到本地格式
          // DIFY的每条消息包含query(用户)和answer(助手)，需要拆分成两条消息
          convertedMessages = []
          // 不需要reverse，保持原始顺序（最新消息在底部）
          messages.forEach((msg: any) => {
            // 处理用户消息的附件
            const userAttachments: FileAttachment[] = []
            if (msg.message_files && Array.isArray(msg.message_files)) {
              msg.message_files.forEach((file: any) => {
                if (file.type === 'image' && file.url && file.belongs_to === 'user') {
                  // 处理文件URL - 如果是相对路径，转换为完整URL（与实时消息处理保持一致）
                  let fullFileUrl = file.url
                  if (fullFileUrl && !fullFileUrl.startsWith('http') && agentConfig?.difyUrl) {
                    const difyBaseUrl = agentConfig.difyUrl.replace(/\/v1$/, '')
                    fullFileUrl = `${difyBaseUrl}${fullFileUrl}`
                    console.log('[EnhancedChat] 转换历史用户图片URL:', {
                      original: file.url,
                      converted: fullFileUrl,
                      agentDifyUrl: agentConfig.difyUrl,
                      difyBaseUrl: difyBaseUrl
                    })
                  }

                  console.log('[EnhancedChat] 处理历史消息用户图片文件:', {
                    id: file.id,
                    type: file.type,
                    originalUrl: file.url,
                    fullUrl: fullFileUrl,
                    belongs_to: file.belongs_to
                  })

                  userAttachments.push({
                    id: file.id || nanoid(),
                    name: `image_${file.id || nanoid()}.png`,
                    type: 'image/png',
                    size: 0,
                    url: fullFileUrl, // 使用转换后的完整URL
                    source: 'user' as const
                  })
                }
              })
            }

            // 只添加有内容的用户消息
            if (msg.query && msg.query.trim()) {
              convertedMessages.push({
                id: nanoid(),
                role: 'user',
                content: msg.query.trim(),
                timestamp: new Date(msg.created_at).getTime(),
                attachments: userAttachments.length > 0 ? userAttachments : undefined
              })
            }

            // 只添加有内容的AI回复
            if (msg.answer && msg.answer.trim()) {
              console.log('[EnhancedChat] 历史消息详细内容:', {
                answer: msg.answer,
                messageFiles: msg.message_files,
                fullMessage: msg
              })

              // 处理历史消息中的AI附件（message_files）
              const attachments: FileAttachment[] = []
              if (msg.message_files && Array.isArray(msg.message_files)) {
                console.log('[EnhancedChat] 原始message_files:', msg.message_files)

                msg.message_files.forEach((file: any) => {
                  console.log('[EnhancedChat] 处理单个文件:', {
                    id: file.id,
                    type: file.type,
                    url: file.url,
                    belongs_to: file.belongs_to,
                    urlLength: file.url?.length,
                    urlStartsWith: file.url?.substring(0, 50)
                  })

                  if (file.type === 'image' && file.url && file.belongs_to === 'assistant') {
                    // 处理文件URL - 如果是相对路径，转换为完整URL（与实时消息处理保持一致）
                    let fullFileUrl = file.url
                    if (fullFileUrl && !fullFileUrl.startsWith('http') && agentConfig?.difyUrl) {
                      const difyBaseUrl = agentConfig.difyUrl.replace(/\/v1$/, '')
                      fullFileUrl = `${difyBaseUrl}${fullFileUrl}`
                      console.log('[EnhancedChat] 转换历史AI图片URL:', {
                        original: file.url,
                        converted: fullFileUrl,
                        agentDifyUrl: agentConfig.difyUrl,
                        difyBaseUrl: difyBaseUrl,
                        originalLength: file.url.length,
                        convertedLength: fullFileUrl.length
                      })
                    } else {
                      console.log('[EnhancedChat] 历史AI图片URL无需转换:', {
                        url: fullFileUrl,
                        startsWithHttp: fullFileUrl?.startsWith('http'),
                        hasAgentConfig: !!agentConfig?.difyUrl
                      })
                    }

                    console.log('[EnhancedChat] 处理历史消息AI图片文件:', {
                      id: file.id,
                      type: file.type,
                      originalUrl: file.url,
                      fullUrl: fullFileUrl,
                      belongs_to: file.belongs_to
                    })

                    const finalAttachment = {
                      id: file.id || nanoid(),
                      name: `image_${file.id || nanoid()}.png`,
                      type: 'image/png',
                      size: 0,
                      url: fullFileUrl, // 使用转换后的完整URL
                      source: 'agent' as const
                    }

                    console.log('[EnhancedChat] 创建的附件对象:', {
                      id: finalAttachment.id,
                      url: finalAttachment.url,
                      urlLength: finalAttachment.url?.length,
                      hasQueryParams: finalAttachment.url?.includes('?'),
                      queryParams: finalAttachment.url?.split('?')[1]
                    })

                    attachments.push(finalAttachment)
                  }
                })
              }

              convertedMessages.push({
                id: nanoid(),
                role: 'assistant',
                content: msg.answer.trim(),
                timestamp: new Date(msg.created_at).getTime(),
                attachments: attachments.length > 0 ? attachments : undefined
              })
            }
          })

          // 按时间排序（确保消息顺序正确）
          convertedMessages.sort((a, b) => a.timestamp - b.timestamp)

          // 更新消息缓存
          messageCacheRef.current[historyConv.id] = {
            messages: convertedMessages,
            lastFetch: now,
            isComplete: messages.length < 100
          }
        } else {
          throw new Error(`获取历史消息失败: ${response.status}`)
        }
        } catch (fetchError) {
          clearTimeout(timeoutId)
          throw fetchError
        }
      }

      // 创建新的会话
      const newSession: ChatSession = {
        id: nanoid(),
        title: historyConv.name || '历史对话',
        messages: convertedMessages,
        lastUpdate: (() => {
          try {
            if (!historyConv.created_at) return new Date()

            let timestamp = Number(historyConv.created_at)

            // 如果是秒级时间戳，转换为毫秒
            if (timestamp < 10000000000) {
              timestamp = timestamp * 1000
            }

            const date = new Date(timestamp)

            // 检查日期是否有效
            if (isNaN(date.getTime()) || date.getFullYear() < 2020) {
              return new Date()
            }

            return date
          } catch (error) {
            console.warn('历史会话时间解析失败:', historyConv.created_at, error)
            return new Date()
          }
        })(),
        difyConversationId: historyConv.id,
        isHistory: true,
        agentName: safeAgentName,
        agentAvatar: actualAgentAvatar,
        originalCreatedAt: historyConv.created_at  // 保存原始创建时间，用于日期分组
      }

      // 添加到会话列表并切换到该会话
      setSessions(prev => [newSession, ...prev])
      setCurrentSessionId(newSession.id)

    } catch (error) {
      console.error('[EnhancedChat] 加载历史对话异常:', error)

      let errorMessage = '加载历史对话失败'
      if (error instanceof Error) {
        if (error.name === 'AbortError') {
          errorMessage = '加载超时 - 历史消息较多，请稍后重试'
        } else {
          errorMessage = error.message
        }
      }
      setHistoryError(errorMessage)
    } finally {
      setIsLoadingHistory(false)
    }
  }, [sessions, agentConfig, safeAgentName, actualAgentAvatar])

  // 初始化时获取历史对话
  useEffect(() => {
    if (agentConfig?.difyUrl && agentConfig?.difyKey) {
      fetchHistoryConversations()
    }
  }, [agentConfig?.difyUrl, agentConfig?.difyKey, fetchHistoryConversations])

  // 删除当前会话（未关联Dify的本地会话）
  const deleteSession = (sessionId: string) => {
    // 获取要删除的会话
    const sessionToDelete = sessions.find(s => s.id === sessionId)
    if (!sessionToDelete) return

    // 如果会话有difyConversationId，使用deleteHistoryConversation
    if (sessionToDelete.difyConversationId) {
      requestDeleteHistoryConversation(sessionToDelete.difyConversationId, sessionToDelete.title)
      return
    }

    // 确认删除
    const confirmDelete = confirm(`确定要删除会话「${sessionToDelete.title}」吗？`)
    if (!confirmDelete) return

    // 从本地会话列表中移除
    setSessions(prev => prev.filter(s => s.id !== sessionId))

    // 如果删除的是当前选中的会话，切换到其他会话
    if (currentSessionId === sessionId) {
      const remainingSessions = sessions.filter(s => s.id !== sessionId && !s.isHistory)
      if (remainingSessions.length > 0) {
        setCurrentSessionId(remainingSessions[0].id)
      } else {
        // 如果没有其他当前会话，创建一个新的
        const newSession: ChatSession = {
          id: `session-${Date.now()}`,
          title: '新对话',
          messages: [],
          lastUpdate: new Date()
        }
        setSessions(prev => [...prev.filter(s => s.id !== sessionId), newSession])
        setCurrentSessionId(newSession.id)
      }
    }

    toast.success('会话已删除')
  }

  // 删除历史对话
  const deleteHistoryConversation = async (conversationId: string) => {
    if (!difyClientRef.current) return

    try {
      await difyClientRef.current.deleteConversation(conversationId)

      // 从历史列表中移除
      setHistoryConversations(prev => prev.filter(conv => conv.id !== conversationId))

      // 更新缓存
      historyCacheRef.current.conversations = historyCacheRef.current.conversations.filter(
        conv => conv.id !== conversationId
      )

      // 如果当前会话是被删除的历史会话，切换到默认会话
      const currentSession = sessions.find(s => s.id === currentSessionId)
      if (currentSession?.difyConversationId === conversationId) {
        const defaultSession = sessions.find(s => !s.difyConversationId)
        if (defaultSession) {
          setCurrentSessionId(defaultSession.id)
        }
      }

      // 从会话列表中移除对应的会话
      setSessions(prev => prev.filter(session => session.difyConversationId !== conversationId))

      toast.success('历史对话已删除')
    } catch (error) {
      console.error('删除历史对话失败:', error)
      toast.error('删除历史对话失败')
    }
  }

  const requestDeleteHistoryConversation = async (conversationId: string | undefined, title?: string) => {
    if (!conversationId) {
      toast.error('缺少会话ID，无法删除')
      return
    }

    const safeTitle = title?.trim() || '未命名对话'

    const secondConfirm = confirm(
      `再次确认：历史对话「${safeTitle}」将被永久删除，确定继续吗？`
    )
    if (!secondConfirm) return

    await deleteHistoryConversation(conversationId)
  }

  // 重命名历史对话
  const renameHistoryConversation = async (conversationId: string, newName: string) => {
    if (!difyClientRef.current) return

    try {
      const result = await difyClientRef.current.renameConversation(conversationId, newName)

      // 更新历史列表
      setHistoryConversations(prev => prev.map(conv =>
        conv.id === conversationId
          ? { ...conv, name: result.name }
          : conv
      ))

      // 更新缓存
      historyCacheRef.current.conversations = historyCacheRef.current.conversations.map(conv =>
        conv.id === conversationId
          ? { ...conv, name: result.name }
          : conv
      )

      // 更新会话列表中对应的会话
      setSessions(prev => prev.map(session =>
        session.difyConversationId === conversationId
          ? { ...session, title: result.name }
          : session
      ))

      toast.success('对话重命名成功')
    } catch (error) {
      console.error('重命名历史对话失败:', error)
      toast.error('重命名历史对话失败')
    }
  }

  // 重命名会话
  const startRenaming = (sessionId: string, currentTitle: string) => {
    setEditingSessionId(sessionId)
    setEditingTitle(currentTitle)
  }

  const saveRename = async () => {
    if (editingSessionId && editingTitle.trim()) {
      const session = sessions.find(s => s.id === editingSessionId)

      if (session?.difyConversationId) {
        // 有Dify会话ID，调用API保存到后端
        await renameHistoryConversation(session.difyConversationId, editingTitle.trim())
      } else {
        // 本地新会话（还没有difyConversationId），只更新本地状态
        setSessions(prev => prev.map(s =>
          s.id === editingSessionId
            ? { ...s, title: editingTitle.trim() }
            : s
        ))
        toast.success('会话已重命名')
      }
    }
    setEditingSessionId(null)
    setEditingTitle('')
  }

  const cancelRename = () => {
    setEditingSessionId(null)
    setEditingTitle('')
  }

  // 智能滚动函数：滚动到底部
  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [])

  // 检测滚动位置，判断用户是否在底部附近
  const handleScroll = useCallback(() => {
    const container = scrollContainerRef.current
    if (!container) return

    const { scrollTop, scrollHeight, clientHeight } = container
    const distanceFromBottom = scrollHeight - scrollTop - clientHeight

    // 只有滚动到最底部（距离<10px）才认为在底部，恢复自动滚动
    const atBottom = distanceFromBottom < 10

    if (atBottom) {
      // 滑到最底部了，恢复自动滚动
      setIsUserScrolling(false)
      setShowScrollToBottom(false)
    } else {
      // 不在底部，停止自动滚动
      setIsUserScrolling(true)
      // 距离底部超过100px才显示"回到底部"按钮
      setShowScrollToBottom(distanceFromBottom > 100)
    }

    isNearBottomRef.current = atBottom
  }, [])

  // 强制滚动到底部（用于"回到底部"按钮）
  const forceScrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    setShowScrollToBottom(false)
    setIsUserScrolling(false)
    isNearBottomRef.current = true
  }, [])

  // 消息变化时智能滚动：只有用户在底部时才自动滚动
  useEffect(() => {
    // 如果用户正在查看历史消息（往上滑了），不自动滚动
    if (isUserScrolling) return
    scrollToBottom()
  }, [currentSession?.messages, scrollToBottom, isUserScrolling])

  // 检测下载链接并生成文件附件
  const detectDownloadLinks = (content: string): FileAttachment[] => {
    const attachments: FileAttachment[] = []

    // 检测Markdown格式的链接 [filename](url)
    const markdownDocRegex = /\[([^\]]+\.(?:docx?|xlsx?|pptx?|pdf|txt|rtf|zip|rar|7z|tar|gz|jpe?g|png|gif|bmp|svg|webp))\]\((https?:\/\/[^\s\)]+)\)/gi
    let match
    while ((match = markdownDocRegex.exec(content)) !== null) {
      const fileName = match[1]
      const fileUrl = match[2]
      const fileExtension = fileName.split('.').pop()?.toLowerCase()

      let fileType = 'application/octet-stream'
      if (fileExtension) {
        switch (fileExtension) {
          case 'pdf': fileType = 'application/pdf'; break
          case 'doc':
          case 'docx': fileType = 'application/msword'; break
          case 'xls':
          case 'xlsx': fileType = 'application/vnd.ms-excel'; break
          case 'ppt':
          case 'pptx': fileType = 'application/vnd.ms-powerpoint'; break
          case 'txt': fileType = 'text/plain'; break
          case 'jpg':
          case 'jpeg': fileType = 'image/jpeg'; break
          case 'png': fileType = 'image/png'; break
          case 'gif': fileType = 'image/gif'; break
          case 'webp': fileType = 'image/webp'; break
        }
      }

      attachments.push({
        id: nanoid(),
        name: fileName,
        type: fileType,
        size: 0,
        url: fileUrl,
        source: 'agent'
      })
    }

    return attachments
  }

  // 初始化 Dify 客户端
  useEffect(() => {
    console.log('[EnhancedChat] Agent配置检查:', {
      hasDifyUrl: !!agentConfig?.difyUrl,
      hasDifyKey: !!agentConfig?.difyKey,
      hasUserId: !!agentConfig?.userId,
      difyUrl: agentConfig?.difyUrl,
      agentConfig
    })

    if (agentConfig?.difyUrl && agentConfig?.difyKey && agentConfig?.userId) {
      console.log('[EnhancedChat] 初始化 Dify 客户端')
      difyClientRef.current = new EnhancedDifyClient({
        baseURL: agentConfig.difyUrl,
        apiKey: agentConfig.difyKey,
        userId: agentConfig.userId,
        enableThinking: Boolean(agentConfig.enableThinking),
        thinkTokensPerSecond: clampThinkSpeed(Number(agentConfig.thinkTokensPerSecond ?? DEFAULT_THINK_SPEED_TPS)),
        autoGenerateName: true
      })
    } else {
      console.warn('[EnhancedChat] Agent配置不完整，无法初始化 Dify 客户端')
    }
  }, [
    agentConfig?.difyUrl,
    agentConfig?.difyKey,
    agentConfig?.userId,
    agentConfig?.enableThinking,
    agentConfig?.thinkTokensPerSecond
  ])

  // 发送消息
  const sendMessage = async () => {
    if ((!input.trim() && attachments.length === 0) || isLoading || isStreaming || !currentSession) return

    if (!difyClientRef.current) {
      console.error('[EnhancedChat] Dify 客户端未初始化')
      toast.error('聊天服务未初始化，请检查Agent配置')
      return
    }

    if (!agentConfig?.difyUrl || !agentConfig?.difyKey) {
      console.error('[EnhancedChat] Agent配置缺失')
      toast.error('Agent配置不完整，无法发送消息')
      return
    }

    const userMessage: Message = {
      id: nanoid(),
      role: 'user',
      content: input.trim(),
      timestamp: Date.now(),
      attachments: attachments.length > 0 ? [...attachments] : undefined
    }

    const assistantMessage: Message = {
      id: nanoid(),
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
      shouldAnimateThinking: isThinkingEnabled,
      isStreaming: true // 默认流式输出（与Dify一致）
    }

    // 更新会话
    setSessions(prev => prev.map(session =>
      session.id === currentSessionId
        ? {
            ...session,
            messages: [...session.messages, userMessage, assistantMessage],
            lastUpdate: new Date(),
            title: session.messages.length === 0 ? input.slice(0, 20) + '...' : session.title
          }
        : session
    ))

    const messageContent = input.trim()
    setInput('')
    setAttachments([])
    setIsLoading(true)
    setIsStreaming(true) // 开启流式状态
    setRequestStartTime(Date.now())

    try {
      let fullContent = ''
      let fullThinkingContent = ''
      let fullAnswerContent = ''
      let fullRawAnswerStream = ''
      let hasThinkingEventChunk = false
      let conversationId = currentSession.conversationId || currentSession.difyConversationId

      if (conversationId) {
        difyClientRef.current.setConversationId(conversationId)
      }

      // 准备文件附件（DIFY格式）
      const difyFiles = attachments.map(attachment => {
        // 根据MIME类型确定DIFY文件类型
        let difyType = 'custom'
        if (attachment.type.startsWith('image/')) {
          difyType = 'image'
        } else if (attachment.type.startsWith('audio/')) {
          difyType = 'audio'
        } else if (attachment.type.startsWith('video/')) {
          difyType = 'video'
        } else if ([
          'application/pdf', 'text/plain', 'text/markdown', 'text/html',
          'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'text/csv', 'application/vnd.ms-powerpoint',
          'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          'application/xml', 'application/epub+zip'
        ].includes(attachment.type)) {
          difyType = 'document'
        }

        if (attachment.uploadFileId) {
          // 已上传的文件
          return {
            type: difyType,
            transfer_method: 'local_file',
            upload_file_id: attachment.uploadFileId
          }
        } else if (attachment.url) {
          // 远程URL文件
          return {
            type: difyType,
            transfer_method: 'remote_url',
            url: attachment.url
          }
        }
        return null
      }).filter(Boolean)

      await difyClientRef.current.sendMessage(
        messageContent,
        (message: DifyStreamMessage) => {
          console.log('[EnhancedChat] 收到流式消息:', message)

          // 优先更新会话ID（用于后续请求保持上下文）
          if (message.conversationId) {
            conversationId = message.conversationId
          }

          // 流式增量内容：实时更新UI
          if (message.type === 'content') {
            const chunk = typeof message.content === 'string' ? message.content : String(message.content)
            fullRawAnswerStream = mergeStreamText(fullRawAnswerStream, chunk)

            if (isThinkingEnabled) {
              // 对 content 累积流做 THINK 拆分，避免 THINK 文本直接混入回答区
              const extractedStream = extractThinkingAndAnswer(fullRawAnswerStream)
              const hasCompleteThinkInStream = hasCompleteThinkSegment(fullRawAnswerStream)
              if (!hasThinkingEventChunk && hasCompleteThinkInStream && extractedStream.thinking) {
                fullThinkingContent = mergeThinkingContent(fullThinkingContent, extractedStream.thinking)
              }

              if (extractedStream.answer) {
                fullAnswerContent = extractedStream.answer
              } else if (!extractedStream.thinking) {
                fullAnswerContent = fullRawAnswerStream
              } else {
                fullAnswerContent = ''
              }
            } else {
              fullAnswerContent = mergeStreamText(fullAnswerContent, chunk)
            }

            fullContent = fullAnswerContent

            setSessions(prev => prev.map(session =>
              session.id === currentSessionId
                ? {
                    ...session,
                    messages: session.messages.map(msg =>
                      msg.id === assistantMessage.id
                        ? {
                            ...msg,
                            content: fullAnswerContent,
                            thinkingContent: fullThinkingContent || undefined,
                            shouldAnimateThinking: (() => {
                              const nextThinking = sanitizeThinkingText(fullThinkingContent || '')
                              const prevThinking = sanitizeThinkingText(toText(msg.thinkingContent, ''))
                              const thinkingGrew = nextThinking.length > prevThinking.length
                              return Boolean(nextThinking) && (Boolean(msg.shouldAnimateThinking) || thinkingGrew)
                            })(),
                            isStreaming: true
                          }
                        : msg
                    )
                  }
                : session
            ))

            return
          }

          if (message.type === 'thinking') {
            if (!isThinkingEnabled) return
            hasThinkingEventChunk = true
            const thinkingChunk = typeof message.content === 'string' ? message.content : String(message.content)
            fullThinkingContent = mergeThinkingContent(fullThinkingContent, thinkingChunk)

            setSessions(prev => prev.map(session =>
              session.id === currentSessionId
                ? {
                    ...session,
                    messages: session.messages.map(msg =>
                      msg.id === assistantMessage.id
                        ? {
                            ...msg,
                            thinkingContent: fullThinkingContent || undefined,
                            shouldAnimateThinking: true,
                            isStreaming: true
                          }
                        : msg
                    )
                  }
                : session
            ))

            return
          }

          // 完成消息：收尾（包含附件/会话ID等）
          if (message.type === 'complete') {
            // 更新会话ID
            if (message.conversationId) {
              conversationId = message.conversationId
              console.log('[EnhancedChat] 更新会话ID:', conversationId)
            }

            // 获取完整内容并拆分 THINK
            const finalRawContent = typeof message.content === 'string' ? message.content : String(message.content)
            const stableFinalRawContent = isThinkingEnabled
              ? (fullRawAnswerStream || finalRawContent)
              : (fullAnswerContent || finalRawContent)
            const extractedFinal = isThinkingEnabled
              ? extractThinkingAndAnswer(stableFinalRawContent)
              : { thinking: '', answer: stableFinalRawContent }
            const hasCompleteThinkInFinal = hasCompleteThinkSegment(stableFinalRawContent)
            if (
              isThinkingEnabled &&
              extractedFinal.thinking &&
              !hasThinkingEventChunk &&
              (hasCompleteThinkInFinal || !extractedFinal.answer)
            ) {
              fullThinkingContent = mergeThinkingContent(fullThinkingContent, extractedFinal.thinking)
            }

            const finalAnswerContent = extractedFinal.answer || (extractedFinal.thinking ? '' : stableFinalRawContent)
            if (finalAnswerContent) {
              fullAnswerContent = finalAnswerContent
            }
            fullContent = fullAnswerContent
            console.log('[EnhancedChat] 完整响应内容长度:', finalRawContent.length)

            // 检测下载链接
            const detectedAttachments = detectDownloadLinks(fullAnswerContent)
            console.log('[EnhancedChat] 检测到的附件:', detectedAttachments)

            // 处理API返回的附件
            let finalAttachments = detectedAttachments
            if (message.metadata?.attachments && Array.isArray(message.metadata.attachments)) {
              console.log('[EnhancedChat] 处理API返回的附件:', message.metadata.attachments)

              const apiAttachments = message.metadata.attachments.map(att => ({
                ...att,
                source: 'agent' as const
              }))

              finalAttachments = [...apiAttachments, ...detectedAttachments]

              // 去重（基于URL）
              const uniqueAttachments = finalAttachments.filter((attachment, index, self) =>
                index === self.findIndex(a => a.url === attachment.url)
              )
              finalAttachments = uniqueAttachments
            }

            // 更新消息
            setSessions(prev => prev.map(session =>
              session.id === currentSessionId
                ? {
                    ...session,
                    messages: session.messages.map(msg =>
                      msg.id === assistantMessage.id
                        ? {
                            ...msg,
                            content: fullAnswerContent,
                            thinkingContent: fullThinkingContent || undefined,
                            shouldAnimateThinking: Boolean(fullThinkingContent) && Boolean(msg.shouldAnimateThinking),
                            attachments: finalAttachments.length > 0 ? finalAttachments : undefined,
                            isStreaming: false
                          }
                        : msg
                    ),
                    conversationId: conversationId,
                    difyConversationId: conversationId || session.difyConversationId
                  }
                : session
            ))

            // 兜底：避免 onAnimationDone 因会话切换/回调丢失导致回答永久被门控
            if (isThinkingEnabled && fullThinkingContent && fullAnswerContent) {
              const fallbackReleaseMs = Math.max(
                1000,
                Math.ceil(fullThinkingContent.length / Math.max(1, thinkSpeedTps) * 1000) + 600
              )
              window.setTimeout(() => {
                setSessions(prev => prev.map(session => ({
                  ...session,
                  messages: session.messages.map(msg =>
                    msg.id === assistantMessage.id
                      ? { ...msg, shouldAnimateThinking: false }
                      : msg
                  )
                })))
              }, fallbackReleaseMs)
            }

            // 更新全局状态
            setIsLoading(false)
            setIsStreaming(false)
          } else if (message.type === 'error') {
            console.error('[EnhancedChat] 收到错误消息:', message.content)

            const errorContent = `❌ 处理过程中出现错误：${message.content}\n\n💡 请重新发送消息或联系管理员。`

            setSessions(prev => prev.map(session =>
              session.id === currentSessionId
                ? {
                    ...session,
                    messages: session.messages.map(msg =>
                      msg.id === assistantMessage.id
                        ? {
                            ...msg,
                            content: errorContent,
                            shouldAnimateThinking: false,
                            isStreaming: false,
                            hasError: true
                          }
                        : msg
                    )
                  }
                : session
            ))

            setIsLoading(false)
            setIsStreaming(false)
          }
        },
        (error: Error) => {
          console.error('Dify 客户端错误:', error)

          // 用户手动停止：不当成“错误”，避免打断已生成内容
          if (error.message.includes('用户停止') || error.message.includes('已停止')) {
            setSessions(prev => prev.map(session =>
              session.id === currentSessionId
                ? {
                    ...session,
                    messages: session.messages.map(msg =>
                      msg.id === assistantMessage.id
                        ? {
                            ...msg,
                            content: (fullContent ? `${fullContent}\n\n` : '') + '⏹️ 请求已停止',
                            shouldAnimateThinking: false,
                            isStreaming: false
                          }
                        : msg
                    )
                  }
                : session
            ))

            setIsStreaming(false)
            setIsLoading(false)
            return
          }

          // 不要立即抛出错误，而是通过消息流处理
          let errorMessage = '处理过程中出现错误'

          if (error.message.includes('timeout') || error.message.includes('超时') || error.message.includes('aborted') || error.name === 'AbortError') {
            errorMessage = '⏰ 请求超时（10分钟），AI响应时间过长'
          } else if (error.message.includes('network') || error.message.includes('fetch')) {
            errorMessage = '🌐 网络连接错误，请检查网络连接'
          } else if (error.message.includes('401')) {
            errorMessage = '🔑 API密钥无效，请联系管理员'
          } else if (error.message.includes('429')) {
            errorMessage = '⚡ 请求过于频繁，请稍后重试'
          } else if (error.message.includes('500')) {
            errorMessage = '🔧 服务器内部错误，请稍后重试'
          } else {
            errorMessage = `❌ 发送失败：${error.message}`
          }

          // 通过消息流发送错误信息，而不是抛出异常
          const errorContent = `${errorMessage}\n\n💡 提示：\n• 您可以重新发送消息继续对话\n• 或者尝试简化问题后重新提问\n• 如果问题持续，请联系管理员`

          setSessions(prev => prev.map(session =>
            session.id === currentSessionId
              ? {
                  ...session,
                  messages: session.messages.map(msg =>
                    msg.id === assistantMessage.id
                      ? {
                          ...msg,
                          content: fullContent + (fullContent ? '\n\n' : '') + errorContent,
                          shouldAnimateThinking: false,
                          isStreaming: false,
                          hasError: true
                        }
                      : msg
                  )
                }
              : session
          ))

          // 设置流式状态为完成
          setIsStreaming(false)
          setIsLoading(false)
        },
        undefined, // onComplete
        difyFiles // 传递文件参数
      )

    } catch (error) {
      console.error('发送消息失败:', error)

      // 只处理那些没有被 onError 回调处理的错误
      // 如果错误已经通过 onError 回调处理，这里就不需要重复处理了
      if (error instanceof Error && !error.message.includes('已通过回调处理')) {
        let errorMessage = '抱歉，发送消息时出现未预期的错误';

        console.log('[EnhancedChat] 未处理的错误详情:', {
          message: error.message,
          name: error.name,
          stack: error.stack?.substring(0, 200)
        })

        if (error.message.includes('用户停止了生成') || error.message.includes('生成已停止')) {
          errorMessage = '⏹️ 生成已停止\n\n您可以重新发送消息继续对话。';
        } else {
          errorMessage = `❌ 发送失败：${error.message}\n\n💡 如果问题持续，请联系管理员。`;
        }

        setSessions(prev => prev.map(session =>
          session.id === currentSessionId
            ? {
                ...session,
                messages: session.messages.map(msg =>
                  msg.id === assistantMessage.id
                    ? {
                        ...msg,
                        content: errorMessage,
                        shouldAnimateThinking: false,
                        isStreaming: false,
                        hasError: true
                      }
                    : msg
                )
              }
            : session
        ))
      }
    } finally {
      setIsLoading(false)
      setIsStreaming(false)
      setRequestStartTime(null)
      // 确保在任何情况下都清空输入框和附件
      setInput('')
      setAttachments([])
    }
  }

  return (
    <>
      {/* 全局样式 */}
      <style jsx global>{`
        /* 表格样式 - 白色背景黑色边框 */
        .message-content table {
          width: 100% !important;
          border-collapse: collapse !important;
          margin: 20px 0 !important;
          background: #ffffff !important;
          border: 2px solid #000000 !important;
          border-radius: 8px !important;
          overflow: hidden !important;
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3) !important;
        }

        .message-content th,
        .message-content td {
          padding: 12px 16px !important;
          text-align: left !important;
          border: 1px solid #000000 !important;
          color: #000000 !important;
          background: #ffffff !important;
        }

        .message-content th {
          background: #f8f9fa !important;
          font-weight: 600 !important;
          color: #000000 !important;
          border-bottom: 2px solid #000000 !important;
        }

        .message-content tr:nth-child(even) td {
          background: #f8f9fa !important;
        }

        .message-content tr:hover td {
          background: #e9ecef !important;
        }

        /* 标题样式 - 黑色文字 */
        .message-content h1,
        .message-content h2,
        .message-content h3,
        .message-content h4,
        .message-content h5,
        .message-content h6 {
          color: #000000 !important;
          margin: 20px 0 16px 0;
          font-weight: 600;
          line-height: 1.3;
        }

        .message-content h2 {
          font-size: 20px;
          border-bottom: 2px solid #000000;
          padding-bottom: 8px;
        }

        /* 基础消息内容样式 - 调小字体 */
        .message-content {
          font-size: 13px !important;
          line-height: 1.5 !important;
          max-width: 100% !important;
          overflow-wrap: break-word !important;
          word-wrap: break-word !important;
          box-sizing: border-box !important;
        }

        /* 段落样式 - 黑色文字 */
        .message-content p {
          margin: 10px 0;
          line-height: 1.5;
          color: #000000 !important;
          font-size: 16px !important;
        }

        /* 用户消息样式 - 白色文字 */
        .user-message .message-content,
        .user-message .message-content p,
        .user-message .message-content h1,
        .user-message .message-content h2,
        .user-message .message-content h3,
        .user-message .message-content h4,
        .user-message .message-content h5,
        .user-message .message-content h6 {
          color: #ffffff !important;
        }

        /* 代码块容器样式 */
        .message-content .code-block-container {
          position: relative !important;
          margin: 16px 0 !important;
          max-width: 100% !important;
          overflow: hidden !important;
        }

        .message-content .copy-button {
          position: absolute !important;
          top: 8px !important;
          right: 8px !important;
          background: rgba(255, 255, 255, 0.1) !important;
          border: 1px solid rgba(255, 255, 255, 0.2) !important;
          border-radius: 4px !important;
          padding: 4px 8px !important;
          color: #f8f8f2 !important;
          font-size: 12px !important;
          cursor: pointer !important;
          transition: all 0.2s ease !important;
          z-index: 10 !important;
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif !important;
        }

        .message-content .copy-button:hover {
          background: rgba(255, 255, 255, 0.2) !important;
          border-color: rgba(255, 255, 255, 0.3) !important;
        }

        .message-content .copy-button.copied {
          background: rgba(34, 197, 94, 0.2) !important;
          border-color: rgba(34, 197, 94, 0.3) !important;
          color: #22c55e !important;
        }

        /* 代码块样式 */
        .message-content pre {
          background: #1e1e1e !important;
          border: 1px solid #333 !important;
          border-radius: 8px !important;
          padding: 16px !important;
          margin: 0 !important;
          overflow-x: auto !important;
          max-width: 100% !important;
          width: 100% !important;
          box-sizing: border-box !important;
          font-family: 'Fira Code', 'Monaco', 'Consolas', monospace !important;
          font-size: 14px !important;
          line-height: 1.5 !important;
          white-space: pre-wrap !important;
          word-wrap: break-word !important;
          word-break: break-all !important;
        }

        .message-content code {
          background: #2d2d2d !important;
          color: #f8f8f2 !important;
          padding: 2px 6px !important;
          border-radius: 4px !important;
          font-family: 'Fira Code', 'Monaco', 'Consolas', monospace !important;
          font-size: 13px !important;
        }

        .message-content pre code {
          background: transparent !important;
          padding: 0 !important;
          border-radius: 0 !important;
          white-space: pre-wrap !important;
          word-wrap: break-word !important;
          word-break: break-all !important;
          display: block !important;
          width: 100% !important;
          max-width: 100% !important;
          overflow-wrap: break-word !important;
        }

        /* 图片样式 - 限制大小 */
        .message-content img {
          max-width: 400px !important;
          max-height: 300px !important;
          width: auto !important;
          height: auto !important;
          object-fit: contain !important;
          border-radius: 8px !important;
          border: 1px solid #e5e7eb !important;
          margin: 8px 0 !important;
          cursor: pointer !important;
          transition: transform 0.2s ease !important;
        }

        .message-content img:hover {
          transform: scale(1.02) !important;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15) !important;
        }

        /* 列表样式优化 - 仿Dify样式，保持原生编号 */
        .message-content ul,
        .message-content ol {
          margin: 16px 0 20px 0 !important;
          padding-left: 28px !important;
          list-style-position: outside !important;
        }

        .message-content ol {
          list-style-type: decimal !important;
        }

        .message-content ul {
          list-style-type: disc !important;
        }

        .message-content li {
          margin: 8px 0 !important;
          line-height: 1.7 !important;
          padding-left: 8px !important;
        }

        /* 列表标记样式 */
        .message-content ol li::marker {
          font-weight: 600 !important;
          color: #1f2937 !important;
        }

        .message-content ul li::marker {
          color: #1f2937 !important;
        }

        /* 嵌套列表 */
        .message-content ul ul,
        .message-content ol ol,
        .message-content ul ol,
        .message-content ol ul {
          margin: 8px 0 !important;
          padding-left: 24px !important;
        }

        /* 链接样式优化 - 仿Dify */
        .message-content a {
          color: #1a73e8 !important;
          text-decoration: none !important;
          border-bottom: 1px solid transparent !important;
          transition: all 0.2s ease !important;
          padding: 1px 2px !important;
          border-radius: 3px !important;
        }

        .message-content a:hover {
          background-color: rgba(26, 115, 232, 0.1) !important;
          border-bottom-color: #1a73e8 !important;
        }

        /* 强调文本样式 - 仿Dify */
        .message-content strong {
          font-weight: 600 !important;
          color: #1f2937 !important;
        }

        /* 分类标题样式 */
        .message-content p:has(strong) {
          margin: 16px 0 8px 0 !important;
        }

        /* 引用块样式 */
        .message-content blockquote {
          border-left: 4px solid #3b82f6 !important;
          padding-left: 16px !important;
          margin: 16px 0 !important;
          color: #6b7280 !important;
          font-style: italic !important;
          background-color: #f8fafc !important;
          padding: 12px 16px !important;
          border-radius: 0 8px 8px 0 !important;
        }
      `}</style>

      <div className="h-full flex bg-white">
        {/* 侧边栏 - DeepSeek风格 */}
        <div className={`${sidebarCollapsed ? 'w-0 overflow-hidden' : 'w-72'} transition-all duration-300 bg-gray-50 border-r border-gray-200 flex flex-col`}>
        {/* 侧边栏头部 - 无分隔线 */}
        <div className="p-4">
          <div className="flex items-center justify-between mb-4">
            <Button
              variant="ghost"
              size="sm"
              onClick={onBack}
              className="text-gray-600 hover:text-gray-900 hover:bg-gray-100"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="ml-2">返回</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              className="text-gray-600 hover:text-gray-900 hover:bg-gray-100"
            >
              <MessageSquare className="w-4 h-4" />
            </Button>
          </div>
          <Button
            onClick={createNewSession}
            variant="outline"
            className="w-full bg-white hover:bg-gray-50 text-gray-700 border border-gray-200 rounded-xl py-5 shadow-sm"
          >
            <RotateCcw className="w-4 h-4 mr-2" />
            开启新对话
          </Button>
        </div>

        {/* 会话列表 - DeepSeek风格简洁设计 */}
        <ScrollArea className="flex-1 px-3 py-2">
            <div className="space-y-1">
              {/* 当前会话 - 简洁列表 */}
              {sessions.filter(session => !session.isHistory).map((session) => (
                <div
                  key={session.id}
                  className={`group w-full px-3 py-2.5 rounded-lg cursor-pointer transition-all duration-200 ${
                    session.id === currentSessionId
                      ? 'bg-blue-50'
                      : 'hover:bg-gray-100'
                  }`}
                  onClick={() => setCurrentSessionId(session.id)}
                >
                  <div className="relative flex items-center min-w-0 pr-14">
                    <div className="flex-1 min-w-0">
                      {editingSessionId === session.id ? (
                        <div className="flex items-center space-x-2">
                          <input
                            type="text"
                            value={editingTitle}
                            onChange={(e) => setEditingTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') saveRename()
                              if (e.key === 'Escape') cancelRename()
                            }}
                            className="flex-1 bg-white text-gray-900 text-sm px-2 py-1 rounded border border-gray-300 focus:outline-none focus:border-blue-400"
                            autoFocus
                          />
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={saveRename}
                            className="text-green-600 hover:text-green-700 hover:bg-green-50 p-1"
                          >
                            <Check className="w-3 h-3" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={cancelRename}
                            className="text-red-500 hover:text-red-600 hover:bg-red-50 p-1"
                          >
                            <X className="w-3 h-3" />
                          </Button>
                        </div>
                      ) : (
                        <span className="text-sm text-gray-700 truncate block min-w-0">
                          {session.title}
                        </span>
                      )}
                    </div>
                    {editingSessionId !== session.id && (
                      <div className="absolute -right-2 top-1/2 -translate-y-1/2 z-10 opacity-0 group-hover:opacity-100 transition-opacity">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={(e) => e.stopPropagation()}
                              className="bg-transparent border-none shadow-none text-gray-400 hover:text-gray-600 hover:bg-transparent p-1"
                            >
                              <MoreHorizontal className="w-4 h-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-36">
                            <DropdownMenuItem
                              onClick={(e) => {
                                e.stopPropagation()
                                startRenaming(session.id, session.title)
                              }}
                            >
                              重命名
                            </DropdownMenuItem>
                            {sessions.filter(s => !s.isHistory).length > 1 && (
                              <DropdownMenuItem
                                onClick={(e) => {
                                  e.stopPropagation()
                                  deleteSession(session.id)
                                }}
                                className="text-red-600"
                              >
                                删除
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {/* 历史会话 - DeepSeek风格按日期分组 */}
              {(() => {
                // 合并已加载和未加载的历史会话
                const allHistoryConversations = [
                  ...sessions.filter(s => s.isHistory).map(s => ({
                    id: s.difyConversationId || s.id,
                    name: s.title,
                    // 使用原始创建时间进行日期分组，避免加载后顺序混乱
                    created_at: s.originalCreatedAt || String(s.lastUpdate.getTime()),
                    inputs: {},
                    isLoaded: true,
                    session: s
                  })),
                  ...historyConversations
                    .filter(hc => !sessions.some(s => s.difyConversationId === hc.id))
                    .map(hc => ({ ...hc, isLoaded: false, session: null }))
                ]

                const grouped = groupConversationsByDate(allHistoryConversations as any)

                return Object.entries(grouped).map(([dateGroup, convs]) => (
                  <div key={dateGroup} className="mt-4">
                    <h4 className="text-xs text-gray-400 px-3 mb-2">{dateGroup}</h4>
                    <div className="space-y-1">
                      {(convs as any[]).map((conv: any) => {
                        const isLoaded = conv.isLoaded
                        const session = conv.session as ChatSession | null
                        const isSelected = session ? session.id === currentSessionId : false

                        return (
                          <div
                            key={conv.id}
                            className={`group w-full px-3 py-2.5 rounded-lg cursor-pointer transition-all duration-200 ${
                              isSelected
                                ? 'bg-blue-50'
                                : 'hover:bg-gray-100'
                            }`}
                            onClick={() => {
                              if (isLoaded && session) {
                                setCurrentSessionId(session.id)
                              } else {
                                loadHistoryConversation(conv)
                              }
                            }}
                          >
                            <div className="relative flex items-center min-w-0 pr-14">
                              <div className="flex-1 min-w-0">
                                {/* 已加载的会话用 editingSessionId，未加载的用 renamingHistoryId */}
                                {(isLoaded && session && editingSessionId === session.id) || (!isLoaded && renamingHistoryId === conv.id) ? (
                                  <div className="flex items-center space-x-2">
                                    <input
                                      type="text"
                                      value={isLoaded ? editingTitle : renamingHistoryTitle}
                                      onChange={(e) => {
                                        if (isLoaded) {
                                          setEditingTitle(e.target.value)
                                        } else {
                                          setRenamingHistoryTitle(e.target.value)
                                        }
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          if (isLoaded) {
                                            saveRename()
                                          } else {
                                            // 保存未加载的历史会话重命名
                                            if (renamingHistoryId && renamingHistoryTitle.trim()) {
                                              renameHistoryConversation(renamingHistoryId, renamingHistoryTitle.trim())
                                            }
                                            setRenamingHistoryId(null)
                                            setRenamingHistoryTitle('')
                                          }
                                        }
                                        if (e.key === 'Escape') {
                                          if (isLoaded) {
                                            cancelRename()
                                          } else {
                                            setRenamingHistoryId(null)
                                            setRenamingHistoryTitle('')
                                          }
                                        }
                                      }}
                                      onClick={(e) => e.stopPropagation()}
                                      className="flex-1 bg-white text-gray-900 text-sm px-2 py-1 rounded border border-gray-300 focus:outline-none focus:border-blue-400"
                                      autoFocus
                                    />
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        if (isLoaded) {
                                          saveRename()
                                        } else {
                                          if (renamingHistoryId && renamingHistoryTitle.trim()) {
                                            renameHistoryConversation(renamingHistoryId, renamingHistoryTitle.trim())
                                          }
                                          setRenamingHistoryId(null)
                                          setRenamingHistoryTitle('')
                                        }
                                      }}
                                      className="text-green-600 hover:text-green-700 hover:bg-green-50 p-1"
                                    >
                                      <Check className="w-3 h-3" />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        if (isLoaded) {
                                          cancelRename()
                                        } else {
                                          setRenamingHistoryId(null)
                                          setRenamingHistoryTitle('')
                                        }
                                      }}
                                      className="text-red-500 hover:text-red-600 hover:bg-red-50 p-1"
                                    >
                                      <X className="w-3 h-3" />
                                    </Button>
                                  </div>
                                ) : (
                                  <span className="text-sm text-gray-700 truncate block min-w-0">
                                    {conv.name || '未命名对话'}
                                  </span>
                                )}
                              </div>
                              {/* 只有不在编辑状态时才显示下拉菜单 */}
                              {!((isLoaded && session && editingSessionId === session.id) || (!isLoaded && renamingHistoryId === conv.id)) && (
                              <div className="absolute -right-2 top-1/2 -translate-y-1/2 z-10 opacity-0 group-hover:opacity-100 transition-opacity">
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      onClick={(e) => e.stopPropagation()}
                                      className="bg-transparent border-none shadow-none text-gray-400 hover:text-gray-600 hover:bg-transparent p-1"
                                    >
                                      <MoreHorizontal className="w-4 h-4" />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end" side="bottom" sideOffset={8} className="w-36 z-50 bg-white shadow-lg border border-gray-200">
                                    <DropdownMenuItem
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        if (isLoaded && session) {
                                          startRenaming(session.id, session.title)
                                        } else {
                                          setRenamingHistoryId(conv.id)
                                          setRenamingHistoryTitle(conv.name || '未命名对话')
                                        }
                                      }}
                                    >
                                      重命名
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        requestDeleteHistoryConversation(
                                          isLoaded && session ? session.difyConversationId : conv.id,
                                          conv.name
                                        )
                                      }}
                                      className="text-red-600"
                                    >
                                      删除
                                    </DropdownMenuItem>
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              </div>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ))
              })()}

              {/* 错误提示 */}
              {historyError && (
                <div className="px-3 mt-2">
                  <div className="text-xs text-red-600 bg-red-50 rounded p-2">
                    {historyError}
                  </div>
                </div>
              )}

              {/* 加载更多按钮 */}
              {hasMoreHistory && !isLoadingHistory && (
                <div className="px-3 mt-3">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => fetchHistoryConversations(false, true)}
                    className="w-full text-gray-500 hover:text-gray-700 hover:bg-gray-100 text-xs"
                  >
                    加载更多历史
                  </Button>
                </div>
              )}

              {isLoadingHistory && (
                <div className="px-3 mt-2 flex items-center justify-center text-gray-400 text-xs">
                  <div className="animate-spin w-3 h-3 border border-gray-400 border-t-transparent rounded-full mr-2" />
                  加载中...
                </div>
              )}
            </div>
          </ScrollArea>
      </div>

      {/* 主聊天区域 - DeepSeek风格纯白背景 */}
      <div className="flex-1 flex flex-col bg-white relative">
        {/* 侧边栏折叠时的展开按钮 */}
        {sidebarCollapsed && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSidebarCollapsed(false)}
            className="absolute top-3 left-3 z-10 text-gray-600 hover:text-gray-900 hover:bg-gray-100"
            title="展开历史对话"
          >
            <Menu className="w-5 h-5" />
          </Button>
        )}

        {/* 顶部栏 - 仅在有消息时显示 */}
        {currentSession?.messages && currentSession.messages.length > 0 &&
         !(currentSession.messages.length === 1 && currentSession.messages[0].role === 'assistant') && (
          <div className="px-6 py-3 border-b border-gray-100 bg-white">
            <div className="flex items-center space-x-3 max-w-4xl mx-auto">
              <Avatar className="w-8 h-8">
                <AvatarImage src={actualAgentAvatar} />
                <AvatarFallback className="bg-gradient-to-r from-blue-500 to-cyan-500 text-white text-sm font-medium">
                  {String(safeAgentName || 'AI')[0] || 'A'}
                </AvatarFallback>
              </Avatar>
              <span className="font-medium text-gray-800">{safeAgentName}</span>
            </div>
          </div>
        )}

        {/* 聊天内容区域 - 空状态居中/有消息正常显示 */}
        {(!currentSession?.messages || currentSession.messages.length === 0 ||
          (currentSession.messages.length === 1 && currentSession.messages[0].role === 'assistant')) ? (
          // 空状态 - DeepSeek风格居中欢迎页
          <div className="flex-1 flex flex-col items-center justify-center p-8">
            <div className="max-w-3xl w-full text-center space-y-6">
              {/* Agent头像 */}
              <Avatar className="w-16 h-16 mx-auto shadow-lg">
                <AvatarImage src={actualAgentAvatar} />
                <AvatarFallback className="bg-gradient-to-r from-blue-500 to-cyan-500 text-white text-2xl font-semibold">
                  {String(safeAgentName || 'AI')[0] || 'A'}
                </AvatarFallback>
              </Avatar>

              {/* 欢迎语 - DeepSeek风格大标题 */}
              <div className="space-y-3">
                <h1 className="text-3xl font-medium text-gray-800">
                  今天有什么可以帮到你?
                </h1>
              </div>

              {/* 空状态下的输入框 - 居中卡片式设计 */}
              <div className="mt-8 max-w-2xl mx-auto">
                <div className="bg-gray-50 rounded-2xl p-4 border border-gray-200 shadow-sm">
                  {/* 附件预览 */}
                  {attachments.length > 0 && (
                    <div className="mb-3 space-y-2">
                      {attachments.map((attachment) => (
                        <div key={attachment.id} className="flex items-center space-x-2 bg-white rounded-lg p-2 border border-gray-200">
                          {attachment.type.startsWith('image/') ? (
                            <Image size={16} className="text-blue-500" />
                          ) : (
                            <FileText size={16} className="text-green-500" />
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="text-sm text-gray-900 truncate">{attachment.name}</div>
                            <div className="text-xs text-gray-500">
                              {(attachment.size / 1024).toFixed(1)}KB
                            </div>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => removeAttachment(attachment.id)}
                            className="text-gray-400 hover:text-red-500 hover:bg-red-50 h-6 w-6 p-0"
                          >
                            <X size={12} />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center space-x-3">
                    {/* 文件上传按钮 */}
                    <input
                      type="file"
                      id="file-upload-welcome"
                      multiple
                      accept="image/*,application/pdf,.doc,.docx,.txt,.csv,.xls,.xlsx,.ppt,.pptx,.xml,.epub,audio/*,video/*"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => document.getElementById('file-upload-welcome')?.click()}
                      disabled={isUploading}
                      className="text-gray-400 hover:text-gray-600 hover:bg-gray-200 h-9 w-9 p-0 rounded-full flex-shrink-0"
                      title={isUploading ? "正在上传文件..." : "上传文件"}
                    >
                      {isUploading ? (
                        <div className="animate-spin w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full" />
                      ) : (
                        <Paperclip size={18} />
                      )}
                    </Button>

                    <div className="flex-1 relative">
                      <Textarea
                        ref={textareaRef}
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        placeholder={`给 ${safeAgentName} 发消息`}
                        className="min-h-[44px] max-h-32 resize-none bg-transparent border-none text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-0 px-2 text-base leading-relaxed"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault()
                            if (!isLoading && (input.trim() || attachments.length > 0)) {
                              sendMessage()
                            }
                          }
                        }}
                      />
                    </div>

                    <Button
                      onClick={sendMessage}
                      disabled={isLoading || (!input.trim() && attachments.length === 0)}
                      className="bg-blue-500 hover:bg-blue-600 text-white h-9 w-9 p-0 rounded-full disabled:opacity-40 disabled:cursor-not-allowed flex-shrink-0 shadow-sm"
                    >
                      {isLoading ? (
                        <div className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
                      ) : (
                        <Send size={16} />
                      )}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          // 有消息 - 正常聊天界面
          <div className="relative flex-1 overflow-hidden">
            <div
              ref={scrollContainerRef}
              onScroll={handleScroll}
              className="h-full overflow-y-auto p-6 bg-gray-50/50"
            >
              <div className="space-y-6 w-full max-w-4xl mx-auto">
                {currentSession?.messages.map((message) => {
                  const isUser = message.role === 'user'

                  return (
                    <div key={message.id} className={`flex w-full ${isUser ? 'justify-end' : 'justify-start'} mb-4`}>
                      <div className={`flex ${isUser ? 'flex-row-reverse' : 'flex-row'} items-start gap-3 ${isUser ? 'max-w-[80%]' : 'w-full'}`}>
                        <Avatar className="w-8 h-8 flex-shrink-0 mt-1">
                          <AvatarImage src={isUser ? actualUserAvatar : actualAgentAvatar} />
                          <AvatarFallback className={`text-white text-sm ${
                            isUser
                              ? 'bg-gradient-to-r from-blue-500 to-blue-600'
                              : 'bg-gradient-to-r from-blue-500 to-cyan-500'
                          }`}>
                            {isUser ? '我' : (String(safeAgentName || 'AI')[0] || 'A')}
                          </AvatarFallback>
                        </Avatar>

                        <div className="flex-1 min-w-0">
                          <div className={`text-base leading-relaxed ${
                            isUser
                              ? 'rounded-2xl px-4 py-2 bg-gray-100 text-gray-800'
                              : 'text-gray-800 py-1'
                          }`} style={{ wordBreak: 'break-word', overflowWrap: 'break-word' }}>
                            {(() => {
                              const safeContent = toText(message.content, '')
                              const thinkingContent = sanitizeThinkingText(toText(message.thinkingContent, ''))
                              const hasThinking = Boolean(thinkingContent)
                              const shouldHoldAnswerUntilThinkingDone = (
                                !isUser &&
                                isThinkingEnabled &&
                                hasThinking &&
                                Boolean(message.shouldAnimateThinking)
                              )
                              const waitingAfterThinking = (
                                !isUser &&
                                isThinkingEnabled &&
                                hasThinking &&
                                !Boolean(message.shouldAnimateThinking) &&
                                Boolean(message.isStreaming) &&
                                safeContent.trim() === ''
                              )
                              const loadingMessages = normalizeTypingMessages(agentConfig?.loadingMessages)
                              const pendingAnswerText = loadingMessages[1] || loadingMessages[0] || '正在查询数据，请稍等...'

                              // 没有回答内容且没有思考内容时，显示等待指示器
                              if (isLoading && !isUser && safeContent.trim() === '' && !hasThinking) {
                                return <TypingIndicator customMessages={agentConfig?.loadingMessages} />
                              }

                              const parsedResponse = safeContent ? parseJsonResponse(safeContent) : null

                              return (
                                <>
                                  {!isUser && isThinkingEnabled && hasThinking && (
                                    <ThinkingStreamPreview
                                      content={thinkingContent}
                                      tokensPerSecond={thinkSpeedTps}
                                      animate={Boolean(message.shouldAnimateThinking)}
                                      showPendingAnswer={waitingAfterThinking}
                                      pendingAnswerText={pendingAnswerText}
                                      onAnimationDone={() => {
                                        setSessions(prev => prev.map(session => {
                                          const hasTargetMessage = session.messages.some(msg => msg.id === message.id)
                                          if (!hasTargetMessage) return session

                                          return {
                                            ...session,
                                            messages: session.messages.map(msg =>
                                              msg.id === message.id
                                                ? { ...msg, shouldAnimateThinking: false }
                                                : msg
                                            )
                                          }
                                        }))
                                      }}
                                    />
                                  )}

                                  {safeContent && !shouldHoldAnswerUntilThinkingDone ? (
                                    parsedResponse?.isJsonResponse
                                      ? <JsonResponseRenderer content={safeContent} agentConfig={agentConfig} attachments={message.attachments} />
                                      : <EnhancedMessageContent content={safeContent} agentConfig={agentConfig} attachments={message.attachments} />
                                  ) : null}
                                </>
                              )
                          })()}

                          {/* 下载链接检测和显示 */}
                          {!isUser && !message.isStreaming && !Boolean(message.shouldAnimateThinking) && (() => {
                            const fileLinks = extractFileLinks(message.content)
                            return fileLinks.length > 0 && (
                              <div className="mt-3 space-y-2">
                                {fileLinks.map((fileLink) => (
                                  <FileCard
                                    key={fileLink.id}
                                    attachment={{
                                      id: fileLink.id,
                                      name: fileLink.name,
                                      type: fileLink.type,
                                      size: fileLink.size,
                                      url: fileLink.downloadUrl,
                                      source: 'agent' as const
                                    }}
                                  />
                                ))}
                              </div>
                            )
                          })()}

                          {/* 错误重试 */}
                          {message.hasError && (
                            <div className="mt-2">
                              <Button
                                size="sm"
                                variant="outline"
                                className="text-red-600 border-red-300 hover:bg-red-50"
                                onClick={() => {
                                  const userMessage = currentSession.messages.find(msg =>
                                    msg.timestamp < message.timestamp && msg.role === 'user'
                                  )
                                  if (userMessage) {
                                    setSessions(prev => prev.map(session =>
                                      session.id === currentSessionId
                                        ? {
                                            ...session,
                                            messages: session.messages.map(msg =>
                                              msg.id === message.id
                                                ? { ...msg, hasError: false, content: '正在重新处理...' }
                                                : msg
                                            )
                                          }
                                        : session
                                    ))
                                    const messageContent = typeof userMessage.content === 'string'
                                      ? userMessage.content
                                      : String(userMessage.content || '')
                                    setInput(messageContent)
                                    setAttachments(userMessage.attachments || [])
                                    setTimeout(() => sendMessage(), 100)
                                  }
                                }}
                                disabled={isLoading || isStreaming}
                              >
                                {isLoading || isStreaming ? '处理中...' : '重试发送'}
                              </Button>
                            </div>
                          )}
                        </div>

                        {/* 时间戳 */}
                        <div className={`text-xs text-gray-400 mt-1 ${isUser ? 'text-right' : 'text-left'}`}>
                          {message.timestamp && !isNaN(message.timestamp)
                            ? new Date(message.timestamp).toLocaleTimeString('zh-CN', {
                                hour: '2-digit',
                                minute: '2-digit',
                                hour12: false
                              })
                            : '刚刚'
                          }
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })}
              <div ref={messagesEndRef} />
            </div>
          </div>

          {/* 回到底部按钮 */}
          {showScrollToBottom && (
            <Button
              onClick={forceScrollToBottom}
              className="absolute bottom-4 right-4 rounded-full w-10 h-10 p-0 bg-white shadow-lg border border-gray-200 hover:bg-gray-50 z-10"
              variant="ghost"
            >
              <ArrowDown className="w-5 h-5 text-gray-600" />
            </Button>
          )}
        </div>
        )}

        {/* 输入框区域 - 只在有消息时显示（空状态时输入框在欢迎页中间） */}
        {currentSession?.messages && currentSession.messages.length > 0 &&
         !(currentSession.messages.length === 1 && currentSession.messages[0].role === 'assistant') && (
        <div className="p-4 bg-white">
          <div className="max-w-4xl mx-auto">
            {/* 附件预览 */}
            {attachments.length > 0 && (
              <div className="mb-3 space-y-2">
                {attachments.map((attachment) => (
                  <div key={attachment.id} className="flex items-center space-x-2 bg-white rounded-lg p-2 border border-gray-200">
                    {attachment.type.startsWith('image/') ? (
                      <Image size={16} className="text-blue-500" />
                    ) : (
                      <FileText size={16} className="text-green-500" />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="text-sm text-gray-900 truncate">{attachment.name}</div>
                      <div className="text-xs text-gray-500">
                        {(attachment.size / 1024).toFixed(1)}KB
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => removeAttachment(attachment.id)}
                      className="text-gray-400 hover:text-red-500 hover:bg-red-50 h-6 w-6 p-0"
                    >
                      <X size={12} />
                    </Button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center space-x-3 bg-gray-50 rounded-2xl p-3 border border-gray-200 shadow-sm">
              {/* 文件上传按钮 */}
              <input
                type="file"
                id="file-upload"
                multiple
                accept="image/*,application/pdf,.doc,.docx,.txt,.csv,.xls,.xlsx,.ppt,.pptx,.xml,.epub,audio/*,video/*"
                onChange={handleFileUpload}
                className="hidden"
              />
              <Button
                variant="ghost"
                size="sm"
                onClick={() => document.getElementById('file-upload')?.click()}
                disabled={isUploading}
                className="text-gray-400 hover:text-gray-600 hover:bg-gray-200 h-9 w-9 p-0 rounded-full flex-shrink-0"
                title={isUploading ? "正在上传文件..." : "上传文件"}
              >
                {isUploading ? (
                  <div className="animate-spin w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full" />
                ) : (
                  <Paperclip size={18} />
                )}
              </Button>

              <div className="flex-1 relative">
                <Textarea
                  ref={textareaRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={`给 ${safeAgentName} 发消息`}
                  className="min-h-[44px] max-h-32 resize-none bg-transparent border-none text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-0 px-2 text-base leading-relaxed"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      if (!isLoading && (input.trim() || attachments.length > 0)) {
                        sendMessage()
                      }
                    }
                  }}
                />
              </div>

              {isLoading ? (
                <Button
                  onClick={() => {
                    console.log('[EnhancedChat] 用户手动停止请求')

                    // 停止当前请求
                    if (difyClientRef.current) {
                      difyClientRef.current.stopCurrentRequest()
                    }

                     // 更新当前消息的状态
                     setSessions(prev => prev.map(session =>
                       session.id === currentSessionId
                         ? {
                             ...session,
                             messages: session.messages.map(msg =>
                               msg.role === 'assistant' && msg.isStreaming
                                 ? {
                                     ...msg,
                                     content: (toText(msg.content, '') ? `${toText(msg.content, '')}\n\n` : '') + '⏹️ 请求已停止',
                                     shouldAnimateThinking: false,
                                     isStreaming: false
                                   }
                                 : msg
                             )
                           }
                         : session
                    ))

                    setIsLoading(false)
                    setIsStreaming(false)
                    setRequestStartTime(null)
                  }}
                  className="bg-red-500 hover:bg-red-600 text-white h-9 w-9 p-0 rounded-full flex-shrink-0 shadow-sm"
                  title="停止生成"
                >
                  <StopCircle size={16} />
                </Button>
              ) : (
                <Button
                  onClick={sendMessage}
                  disabled={isLoading || (!input.trim() && attachments.length === 0)}
                  className="bg-blue-500 hover:bg-blue-600 text-white h-9 w-9 p-0 rounded-full disabled:opacity-40 disabled:cursor-not-allowed flex-shrink-0 shadow-sm"
                >
                  {isLoading ? (
                    <div className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
                  ) : (
                    <Send size={16} />
                  )}
                </Button>
              )}
            </div>
          </div>
        </div>
        )}
      </div>
    </div>
    </>
  )
}

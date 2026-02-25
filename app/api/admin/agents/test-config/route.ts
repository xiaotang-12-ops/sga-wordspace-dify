import { NextRequest, NextResponse } from 'next/server'
import { withAdminAuth } from '@/lib/auth/middleware'
import { z } from 'zod'

// 定义平台枚举
enum AgentPlatform {
  DIFY = 'DIFY',
  RAGFLOW = 'RAGFLOW',
  HIAGENT = 'HIAGENT',
  OPENAI = 'OPENAI',
  CLAUDE = 'CLAUDE',
  CUSTOM = 'CUSTOM'
}

// 验证schema
const testConfigSchema = z.object({
  platform: z.nativeEnum(AgentPlatform),
  config: z.record(z.any())
})

// 测试Dify连接
async function testDifyConnection(config: any): Promise<{ success: boolean, message: string }> {
  try {
    const { baseUrl, apiKey, timeout = 30000 } = config
    
    if (!baseUrl || !apiKey) {
      return { success: false, message: 'Base URL和API Key不能为空' }
    }

    // 验证URL格式
    try {
      new URL(baseUrl)
    } catch {
      return { success: false, message: 'Base URL格式不正确' }
    }

    // 1) 先测试 /parameters（URL/Key 基础可用性）
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), timeout)

    const response = await fetch(`${baseUrl.replace(/\/$/, '')}/parameters`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      signal: controller.signal
    })

    clearTimeout(timeoutId)

    if (response.ok) {
      // 2) 再测试 /chat-messages（必须“可聊天/流式输出”才算成功，避免假阳性）
      const chatController = new AbortController()
      const chatTimeoutId = setTimeout(() => chatController.abort(), timeout)

      const chatResp = await fetch(`${baseUrl.replace(/\/$/, '')}/chat-messages`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          inputs: {},
          query: 'Hello, this is a connection test.',
          response_mode: 'streaming',
          user: 'test-user'
        }),
        signal: chatController.signal
      })

      clearTimeout(chatTimeoutId)

      if (!chatResp.ok) {
        const errorText = await chatResp.text().catch(() => '')
        return { success: false, message: `聊天测试失败: ${chatResp.status} ${errorText || chatResp.statusText}` }
      }

      const reader = chatResp.body?.getReader()
      if (!reader) {
        return { success: false, message: '聊天测试失败: 无法读取响应流' }
      }

      const decoder = new TextDecoder()
      let buffer = ''
      let gotMessage = false

      try {
        while (!gotMessage) {
          const { done, value } = await reader.read()
          if (done) break

          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split('\n')
          buffer = lines.pop() || ''

          for (const line of lines) {
            const trimmed = line.trim()
            if (!trimmed.startsWith('data: ')) continue

            const dataStr = trimmed.slice(6).trim()
            if (!dataStr || dataStr === '[DONE]') continue

            let data: any
            try {
              data = JSON.parse(dataStr)
            } catch {
              continue
            }

            if (data?.event === 'error') {
              return { success: false, message: `聊天测试失败: ${data?.message || 'invalid_param'}` }
            }

            if (data?.event === 'message' || data?.event === 'agent_message' || data?.event === 'message_end' || data?.event === 'agent_message_end') {
              gotMessage = true
              break
            }
          }
        }
      } finally {
        try {
          await reader.cancel()
        } catch {
          // ignore
        }
      }

      if (!gotMessage) {
        return { success: false, message: '聊天测试失败: 未收到有效的流式响应（请检查应用类型/输入参数）' }
      }

      return { success: true, message: 'Dify连接测试成功（参数+聊天均通过，支持流式输出）' }
    } else if (response.status === 401) {
      return { success: false, message: 'API Key无效，请检查权限' }
    } else if (response.status === 404) {
      return { success: false, message: 'API端点不存在，请检查Base URL' }
    } else {
      return { success: false, message: `连接失败: ${response.status} ${response.statusText}` }
    }
  } catch (error: any) {
    if (error.name === 'AbortError') {
      return { success: false, message: '连接超时，请检查网络或增加超时时间' }
    }
    return { success: false, message: `连接错误: ${error.message}` }
  }
}

// 测试OpenAI连接
async function testOpenAIConnection(config: any): Promise<{ success: boolean, message: string }> {
  try {
    const { apiKey, model = 'gpt-3.5-turbo', baseUrl = 'https://api.openai.com/v1' } = config
    
    if (!apiKey) {
      return { success: false, message: 'API Key不能为空' }
    }

    const response = await fetch(`${baseUrl}/models`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      }
    })

    if (response.ok) {
      const data = await response.json()
      const hasModel = data.data?.some((m: any) => m.id === model)
      if (hasModel) {
        return { success: true, message: `OpenAI连接成功，模型 ${model} 可用` }
      } else {
        return { success: true, message: 'OpenAI连接成功，但指定模型可能不可用' }
      }
    } else if (response.status === 401) {
      return { success: false, message: 'API Key无效' }
    } else {
      return { success: false, message: `连接失败: ${response.status}` }
    }
  } catch (error: any) {
    return { success: false, message: `连接错误: ${error.message}` }
  }
}

// 测试Claude连接
async function testClaudeConnection(config: any): Promise<{ success: boolean, message: string }> {
  try {
    const { apiKey, model = 'claude-3-sonnet-20240229' } = config
    
    if (!apiKey) {
      return { success: false, message: 'API Key不能为空' }
    }

    // Claude API测试 - 发送一个简单的消息
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model,
        max_tokens: 10,
        messages: [{ role: 'user', content: 'test' }]
      })
    })

    if (response.ok) {
      return { success: true, message: `Claude连接成功，模型 ${model} 可用` }
    } else if (response.status === 401) {
      return { success: false, message: 'API Key无效' }
    } else if (response.status === 400) {
      const error = await response.json()
      if (error.error?.type === 'invalid_request_error') {
        return { success: true, message: 'Claude连接成功（API Key有效）' }
      }
      return { success: false, message: `请求错误: ${error.error?.message || '未知错误'}` }
    } else {
      return { success: false, message: `连接失败: ${response.status}` }
    }
  } catch (error: any) {
    return { success: false, message: `连接错误: ${error.message}` }
  }
}

// 测试自定义平台连接
async function testCustomConnection(config: any): Promise<{ success: boolean, message: string }> {
  try {
    const { baseUrl, apiKey, headers = {} } = config
    
    if (!baseUrl) {
      return { success: false, message: 'Base URL不能为空' }
    }

    // 验证URL格式
    try {
      new URL(baseUrl)
    } catch {
      return { success: false, message: 'Base URL格式不正确' }
    }

    const requestHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      ...headers
    }

    if (apiKey) {
      requestHeaders['Authorization'] = `Bearer ${apiKey}`
    }

    const response = await fetch(baseUrl, {
      method: 'GET',
      headers: requestHeaders
    })

    if (response.ok) {
      return { success: true, message: '自定义平台连接成功' }
    } else {
      return { success: false, message: `连接失败: ${response.status} ${response.statusText}` }
    }
  } catch (error: any) {
    return { success: false, message: `连接错误: ${error.message}` }
  }
}

async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const validation = testConfigSchema.safeParse(body)
    
    if (!validation.success) {
      return NextResponse.json(
        { error: { code: 'VALIDATION_ERROR', message: '参数验证失败', details: validation.error.errors } },
        { status: 400 }
      )
    }

    const { platform, config } = validation.data

    let result: { success: boolean, message: string }

    switch (platform) {
      case AgentPlatform.DIFY:
        result = await testDifyConnection(config)
        break
      case AgentPlatform.OPENAI:
        result = await testOpenAIConnection(config)
        break
      case AgentPlatform.CLAUDE:
        result = await testClaudeConnection(config)
        break
      case AgentPlatform.CUSTOM:
        result = await testCustomConnection(config)
        break
      case AgentPlatform.RAGFLOW:
      case AgentPlatform.HIAGENT:
        result = { success: false, message: `${platform} 平台连接测试暂未实现` }
        break
      default:
        result = { success: false, message: '不支持的平台类型' }
    }

    return NextResponse.json({
      success: result.success,
      message: result.message,
      platform,
      timestamp: new Date().toISOString()
    })

  } catch (error) {
    console.error('测试连接配置失败:', error)
    return NextResponse.json(
      { error: { code: 'INTERNAL_ERROR', message: '测试连接失败' } },
      { status: 500 }
    )
  }
}

export { POST }
export const dynamic = 'force-dynamic'

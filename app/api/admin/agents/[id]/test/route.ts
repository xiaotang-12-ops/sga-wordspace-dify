/**
 * Agent连接测试 API
 * POST /api/admin/agents/[id]/test - 测试Agent连接
 */

import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { withAdminAuth } from '@/lib/auth/middleware'

// 定义平台枚举
enum AgentPlatform {
  DIFY = 'DIFY',
  RAGFLOW = 'RAGFLOW',
  HIAGENT = 'HIAGENT',
  OPENAI = 'OPENAI',
  CLAUDE = 'CLAUDE',
  CUSTOM = 'CUSTOM'
}

// 平台测试器接口
interface PlatformTester {
  test(config: any): Promise<{ success: boolean; message: string; details?: any }>
}

// Dify平台测试器
class DifyTester implements PlatformTester {
  async test(config: any): Promise<{ success: boolean; message: string; details?: any }> {
    try {
      const { baseUrl, apiKey, timeout = 30000 } = config
      const startedAt = Date.now()
       
      // 构建测试URL
      const testUrl = `${baseUrl.replace(/\/$/, '')}/chat-messages`
       
      const response = await fetch(testUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          inputs: {},
          query: "Hello, this is a connection test.",
          response_mode: "streaming",
          user: "test-user"
        }),
        signal: AbortSignal.timeout(timeout)
      })

      if (!response.ok) {
        const errorText = await response.text()
        return {
          success: false,
          message: `Dify连接失败: ${response.status} ${response.statusText}`,
          details: { status: response.status, error: errorText }
        }
      }

      // 必须“可聊天”才算测试成功：读取一段SSE，确认不是 error 事件
      const reader = response.body?.getReader()
      if (!reader) {
        return {
          success: false,
          message: 'Dify连接失败: 无法读取响应流',
          details: { status: response.status }
        }
      }

      const decoder = new TextDecoder()
      let buffer = ''
      let previewAnswer = ''
      let conversationId: string | undefined
      let messageId: string | undefined
      let shouldStop = false

      try {
        while (!shouldStop) {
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
              return {
                success: false,
                message: `Dify连接失败: ${data?.message || 'invalid_param'}`,
                details: { status: response.status, error: data }
              }
            }

            if (data?.event === 'message' || data?.event === 'agent_message') {
              if (typeof data?.answer === 'string' && data.answer) {
                previewAnswer += data.answer
                // 只取一小段作为“可聊天”证明，避免读完整条回复
                if (previewAnswer.length >= 10) {
                  shouldStop = true
                  break
                }
              }
            }

            if (data?.event === 'message_end' || data?.event === 'agent_message_end') {
              conversationId = data?.conversation_id || conversationId
              messageId = data?.message_id || messageId
              shouldStop = true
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

      const tookMs = Date.now() - startedAt
      if (!previewAnswer && !conversationId && !messageId) {
        return {
          success: false,
          message: 'Dify连接失败: 未收到有效的流式响应（请检查应用类型/输入参数）',
          details: { status: response.status, tookMs }
        }
      }

      return {
        success: true,
        message: 'Dify连接测试成功（可正常聊天/流式输出）',
        details: {
          status: response.status,
          tookMs,
          conversationId,
          messageId,
          preview: previewAnswer ? previewAnswer.slice(0, 50) : undefined
        }
      }
    } catch (error) {
      return {
        success: false,
        message: `Dify连接测试失败: ${error instanceof Error ? error.message : '未知错误'}`,
        details: { error: error instanceof Error ? error.message : error }
      }
    }
  }
}

// RAGFlow平台测试器
class RAGFlowTester implements PlatformTester {
  async test(config: any): Promise<{ success: boolean; message: string; details?: any }> {
    try {
      const { baseUrl, apiKey } = config
      
      // RAGFlow API测试（根据实际API调整）
      const testUrl = `${baseUrl.replace(/\/$/, '')}/api/v1/chat`
      
      const response = await fetch(testUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: "Hello, this is a connection test."
        }),
        signal: AbortSignal.timeout(30000)
      })

      if (response.ok) {
        return {
          success: true,
          message: 'RAGFlow连接测试成功',
          details: { status: response.status }
        }
      } else {
        return {
          success: false,
          message: `RAGFlow连接失败: ${response.status} ${response.statusText}`,
          details: { status: response.status }
        }
      }
    } catch (error) {
      return {
        success: false,
        message: `RAGFlow连接测试失败: ${error instanceof Error ? error.message : '未知错误'}`,
        details: { error: error instanceof Error ? error.message : error }
      }
    }
  }
}

// HiAgent平台测试器
class HiAgentTester implements PlatformTester {
  async test(config: any): Promise<{ success: boolean; message: string; details?: any }> {
    try {
      const { baseUrl, apiKey } = config
      
      // HiAgent API测试（根据实际API调整）
      const testUrl = `${baseUrl.replace(/\/$/, '')}/api/chat`
      
      const response = await fetch(testUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: "Hello, this is a connection test."
        }),
        signal: AbortSignal.timeout(30000)
      })

      if (response.ok) {
        return {
          success: true,
          message: 'HiAgent连接测试成功',
          details: { status: response.status }
        }
      } else {
        return {
          success: false,
          message: `HiAgent连接失败: ${response.status} ${response.statusText}`,
          details: { status: response.status }
        }
      }
    } catch (error) {
      return {
        success: false,
        message: `HiAgent连接测试失败: ${error instanceof Error ? error.message : '未知错误'}`,
        details: { error: error instanceof Error ? error.message : error }
      }
    }
  }
}

// OpenAI平台测试器
class OpenAITester implements PlatformTester {
  async test(config: any): Promise<{ success: boolean; message: string; details?: any }> {
    try {
      const { apiKey, model = 'gpt-3.5-turbo', baseUrl = 'https://api.openai.com' } = config
      
      const testUrl = `${baseUrl.replace(/\/$/, '')}/v1/chat/completions`
      
      const response = await fetch(testUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: 'Hello, this is a connection test.' }],
          max_tokens: 10
        }),
        signal: AbortSignal.timeout(30000)
      })

      if (response.ok) {
        return {
          success: true,
          message: 'OpenAI连接测试成功',
          details: { status: response.status, model }
        }
      } else {
        return {
          success: false,
          message: `OpenAI连接失败: ${response.status} ${response.statusText}`,
          details: { status: response.status }
        }
      }
    } catch (error) {
      return {
        success: false,
        message: `OpenAI连接测试失败: ${error instanceof Error ? error.message : '未知错误'}`,
        details: { error: error instanceof Error ? error.message : error }
      }
    }
  }
}

// Claude平台测试器
class ClaudeTester implements PlatformTester {
  async test(config: any): Promise<{ success: boolean; message: string; details?: any }> {
    try {
      const { apiKey, model = 'claude-3-sonnet-20240229' } = config
      
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'Content-Type': 'application/json',
          'anthropic-version': '2023-06-01'
        },
        body: JSON.stringify({
          model,
          max_tokens: 10,
          messages: [{ role: 'user', content: 'Hello, this is a connection test.' }]
        }),
        signal: AbortSignal.timeout(30000)
      })

      if (response.ok) {
        return {
          success: true,
          message: 'Claude连接测试成功',
          details: { status: response.status, model }
        }
      } else {
        return {
          success: false,
          message: `Claude连接失败: ${response.status} ${response.statusText}`,
          details: { status: response.status }
        }
      }
    } catch (error) {
      return {
        success: false,
        message: `Claude连接测试失败: ${error instanceof Error ? error.message : '未知错误'}`,
        details: { error: error instanceof Error ? error.message : error }
      }
    }
  }
}

// 自定义平台测试器
class CustomTester implements PlatformTester {
  async test(config: any): Promise<{ success: boolean; message: string; details?: any }> {
    try {
      const { baseUrl, apiKey, headers = {} } = config
      
      const response = await fetch(baseUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          ...headers
        },
        body: JSON.stringify({
          message: "Hello, this is a connection test."
        }),
        signal: AbortSignal.timeout(30000)
      })

      if (response.ok) {
        return {
          success: true,
          message: '自定义平台连接测试成功',
          details: { status: response.status }
        }
      } else {
        return {
          success: false,
          message: `自定义平台连接失败: ${response.status} ${response.statusText}`,
          details: { status: response.status }
        }
      }
    } catch (error) {
      return {
        success: false,
        message: `自定义平台连接测试失败: ${error instanceof Error ? error.message : '未知错误'}`,
        details: { error: error instanceof Error ? error.message : error }
      }
    }
  }
}

// 平台测试器映射
const platformTesters: Record<AgentPlatform, PlatformTester> = {
  DIFY: new DifyTester(),
  RAGFLOW: new RAGFlowTester(),
  HIAGENT: new HiAgentTester(),
  OPENAI: new OpenAITester(),
  CLAUDE: new ClaudeTester(),
  CUSTOM: new CustomTester(),
}

// POST /api/admin/agents/[id]/test - 测试Agent连接
export const POST = withAdminAuth(async (request, context) => {
  try {
    const user = request.user!
    const agentId = context.params.id

    // 获取Agent信息
    const agent = await prisma.agent.findFirst({
      where: {
        id: agentId,
        companyId: user.companyId,
      }
    })

    if (!agent) {
      return NextResponse.json(
        {
          error: {
            code: 'AGENT_NOT_FOUND',
            message: 'Agent不存在'
          }
        },
        { status: 404 }
      )
    }

    // 检查平台配置
    if (!agent.platformConfig) {
      return NextResponse.json(
        {
          error: {
            code: 'NO_PLATFORM_CONFIG',
            message: '未配置平台信息'
          }
        },
        { status: 400 }
      )
    }

    // 获取对应的测试器
    const tester = platformTesters[agent.platform]
    if (!tester) {
      return NextResponse.json(
        {
          error: {
            code: 'UNSUPPORTED_PLATFORM',
            message: `不支持的平台: ${agent.platform}`
          }
        },
        { status: 400 }
      )
    }

    // 执行连接测试
    const testResult = await tester.test(agent.platformConfig)

    // 更新Agent状态
    await prisma.agent.update({
      where: { id: agentId },
      data: {
        isOnline: testResult.success,
        connectionTestedAt: new Date(),
        lastError: testResult.success ? null : testResult.message,
      }
    })

    return NextResponse.json({
      data: {
        agentId,
        platform: agent.platform,
        testResult,
        testedAt: new Date().toISOString()
      },
      message: testResult.success ? '连接测试成功' : '连接测试失败'
    })

  } catch (error) {
    console.error('Agent连接测试失败:', error)
    return NextResponse.json(
      {
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Agent连接测试失败'
        }
      },
      { status: 500 }
    )
  } finally {
    await prisma.$disconnect()
  }
})

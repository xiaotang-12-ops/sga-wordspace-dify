import { NextRequest, NextResponse } from "next/server";

// 默认配置（向后兼容）
const DEFAULT_DIFY_BASE_URL = "http://192.144.232.60/v1";
const DEFAULT_DIFY_API_KEY = "app-P0zICVDnPuLSteB4iM7SClQi";

// 超时和重试配置
const DIFY_TIMEOUT_MS = 600000; // 600秒（10分钟），适应工具调用的长时间需求
const MAX_RETRIES = 3;
const RETRY_DELAYS = [1000, 2000, 4000]; // 指数退避：1s, 2s, 4s

// 创建带超时的fetch函数
async function fetchWithTimeout(url: string, options: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal
    });
    clearTimeout(timeoutId);
    return response;
  } catch (error) {
    clearTimeout(timeoutId);
    throw error;
  }
}

// 判断是否应该重试的错误
function shouldRetry(error: any, attempt: number): boolean {
  if (attempt >= MAX_RETRIES) return false;

  // 网络错误或超时错误应该重试
  if (error.name === 'AbortError' || error.name === 'TypeError') return true;

  // HTTP 5xx 服务器错误应该重试
  if (error.status >= 500) return true;

  // HTTP 429 (Too Many Requests) 应该重试
  if (error.status === 429) return true;

  return false;
}

// 延迟函数
function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

type ThinkExtractResult = {
  thinking: string;
  answer: string;
  hasThinkMarker: boolean;
};

const THINK_OPEN_REGEX = /[\[【]\s*(?:THINK|思考|开始思考)\s*[\]】]/i;
const THINK_CLOSE_REGEX = /[\[【]\s*\/\s*(?:THINK|思考)\s*[\]】]|[\[【]\s*(?:结束思考)\s*[\]】]/i;
const THINK_OPEN_REGEX_GLOBAL = /[\[【]\s*(?:THINK|思考|开始思考)\s*[\]】]/gi;

function toSafeText(value: unknown): string {
  if (typeof value === "string") return value;
  if (value === null || value === undefined) return "";
  return String(value);
}

function sanitizeThinkText(raw: string): string {
  return toSafeText(raw)
    .replace(/<\s*\/?\s*think\s*>/gi, "")
    .replace(/[\[【]\s*(?:THINK|思考|开始思考)\s*[\]】]/gi, "")
    .replace(/[\[【]\s*\/\s*(?:THINK|思考)\s*[\]】]/gi, "")
    .replace(/[\[【]\s*(?:结束思考)\s*[\]】]/gi, "")
    .trim();
}

function extractThinkPayloadFromText(raw: unknown): ThinkExtractResult {
  const safeRaw = toSafeText(raw).trim();
  if (!safeRaw) return { thinking: "", answer: "", hasThinkMarker: false };

  const openMatch = THINK_OPEN_REGEX.exec(safeRaw);
  if (!openMatch || openMatch.index === undefined) {
    return { thinking: "", answer: safeRaw, hasThinkMarker: false };
  }

  const openStart = openMatch.index;
  const openEnd = openStart + openMatch[0].length;
  const restAfterOpen = safeRaw.slice(openEnd);
  const closeMatch = THINK_CLOSE_REGEX.exec(restAfterOpen);

  if (closeMatch && closeMatch.index !== undefined && closeMatch.index >= 0) {
    const closeStart = openEnd + closeMatch.index;
    const closeEnd = closeStart + closeMatch[0].length;
    const thinking = sanitizeThinkText(safeRaw.slice(openEnd, closeStart));
    const answer = `${safeRaw.slice(0, openStart)} ${safeRaw.slice(closeEnd)}`.trim();

    return {
      thinking,
      answer,
      hasThinkMarker: true,
    };
  }

  // 双开标记：[THINK]... [THINK] ...（兼容大小写、空格、全角）
  THINK_OPEN_REGEX_GLOBAL.lastIndex = 0;
  const repeatedMatches = [...safeRaw.matchAll(THINK_OPEN_REGEX_GLOBAL)];
  if (repeatedMatches.length >= 2) {
    const first = repeatedMatches[0];
    const second = repeatedMatches[1];
    const firstEnd = (first.index || 0) + first[0].length;
    const secondStart = second.index || 0;
    const secondEnd = secondStart + second[0].length;

    return {
      thinking: sanitizeThinkText(safeRaw.slice(firstEnd, secondStart)),
      answer: safeRaw.slice(secondEnd).trim(),
      hasThinkMarker: true,
    };
  }

  // 只有一个 THINK 标记时，视为纯思考内容（后续分片可能补齐第二个 THINK）
  return {
    thinking: sanitizeThinkText(restAfterOpen),
    answer: "",
    hasThinkMarker: true,
  };
}

function hasCompleteThinkSegment(raw: unknown): boolean {
  const safeRaw = toSafeText(raw);
  if (!safeRaw) return false;
  if (THINK_CLOSE_REGEX.test(safeRaw)) return true;
  THINK_OPEN_REGEX_GLOBAL.lastIndex = 0;
  const openMatches = [...safeRaw.matchAll(THINK_OPEN_REGEX_GLOBAL)];
  return openMatches.length >= 2;
}

function resolveWorkflowOutputs(data: any): any {
  if (!data || typeof data !== "object") return null;

  if (data.outputs) return data.outputs;
  if (data.data?.outputs) return data.data.outputs;
  return null;
}

function resolveWorkflowAnswer(data: any): string {
  const outputs = resolveWorkflowOutputs(data);
  if (!outputs) return "";

  if (typeof outputs === "string") return outputs;
  if (typeof outputs !== "object") return toSafeText(outputs);

  const candidate =
    outputs.answer ??
    outputs.result ??
    outputs.output ??
    outputs.content ??
    outputs.text;

  if (candidate !== undefined && candidate !== null) {
    return toSafeText(candidate);
  }

  return JSON.stringify(outputs);
}

function normalizeBoolean(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") return value.toLowerCase() === "true";
  if (typeof value === "number") return value === 1;
  return false;
}

function normalizeThinkSpeed(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 10;
  const rounded = Math.round(parsed);
  return Math.min(100, Math.max(1, rounded));
}

function appendStreamDelta(current: string, incoming: string): { next: string; delta: string } {
  const safeCurrent = toSafeText(current);
  const safeIncoming = toSafeText(incoming);

  if (!safeIncoming) return { next: safeCurrent, delta: "" };
  if (!safeCurrent) return { next: safeIncoming, delta: safeIncoming };
  if (safeIncoming === safeCurrent) return { next: safeCurrent, delta: "" };

  // 兼容“累计全量”模式：incoming = current + 增量
  if (safeIncoming.startsWith(safeCurrent)) {
    return {
      next: safeIncoming,
      delta: safeIncoming.slice(safeCurrent.length),
    };
  }

  // 兼容“重复片段重发”模式：incoming 等于 current 末尾内容
  if (safeCurrent.endsWith(safeIncoming)) {
    return { next: safeCurrent, delta: "" };
  }

  const maxOverlap = Math.min(safeCurrent.length, safeIncoming.length);
  for (let overlap = maxOverlap; overlap > 0; overlap -= 1) {
    if (safeCurrent.slice(-overlap) === safeIncoming.slice(0, overlap)) {
      const suffix = safeIncoming.slice(overlap);
      return {
        next: safeCurrent + suffix,
        delta: suffix,
      };
    }
  }

  return {
    next: safeCurrent + safeIncoming,
    delta: safeIncoming,
  };
}

export async function POST(req: NextRequest) {
  console.log("[Dify Chat] 收到请求:", req.method, req.url);

  try {
    // 获取请求体
    const body = await req.json();
    // 避免在日志中泄露敏感信息（如 Dify API Key）
    const safeBodyForLog = {
      ...body,
      agentConfig: body?.agentConfig
        ? {
            ...body.agentConfig,
            difyKey: body.agentConfig.difyKey ? "***" : body.agentConfig.difyKey,
          }
        : body?.agentConfig,
    };
    console.log("[Dify Chat] 请求体:", JSON.stringify(safeBodyForLog, null, 2));

    const enableThinking = normalizeBoolean(body?.agentConfig?.enableThinking);
    const thinkTokensPerSecond = normalizeThinkSpeed(body?.agentConfig?.thinkTokensPerSecond);
    console.log("[Dify Chat] 思考配置:", {
      enableThinking,
      thinkTokensPerSecond
    });

    // 获取Agent配置（优先使用传入的配置）
    const difyBaseUrl = body.agentConfig?.difyUrl || DEFAULT_DIFY_BASE_URL;
    const difyApiKey = body.agentConfig?.difyKey || DEFAULT_DIFY_API_KEY;

    console.log("[Dify Chat] 使用配置:", {
      difyBaseUrl,
      hasApiKey: !!difyApiKey,
      userId: body.agentConfig?.userId || body.user
    });

    // 处理不同的请求格式
    let query = "";
    let userId = body.agentConfig?.userId || body.user || "demo-user";

    if (body.query) {
      // 直接的Dify格式
      query = body.query;
    } else if (body.messages) {
      // NextChat格式，转换为Dify格式
      const lastMessage = body.messages[body.messages.length - 1];
      query = lastMessage?.content || "";
    }

    // 处理文件附件
    const files: any[] = [];

    console.log("[Dify Chat] 检查files参数:", {
      hasFiles: !!body.files,
      filesType: typeof body.files,
      filesLength: Array.isArray(body.files) ? body.files.length : 'not array',
      files: body.files
    });

    // 如果直接传递了files参数（Dify格式）
    if (body.files && Array.isArray(body.files)) {
      files.push(...body.files);
      console.log("[Dify Chat] 添加了files参数:", files);
    }

    // 如果是从messages中提取附件（NextChat格式）
    const lastMessage = body.messages?.[body.messages.length - 1];
    if (lastMessage?.attachments && Array.isArray(lastMessage.attachments)) {
      for (const attachment of lastMessage.attachments) {
        if (attachment.base64) {
          try {
            // 将base64转换为文件并上传到Dify
            const base64Data = attachment.base64.split(',')[1]; // 移除data:image/jpeg;base64,前缀
            const buffer = Buffer.from(base64Data, 'base64');

            // 创建FormData上传文件
            const formData = new FormData();
            const blob = new Blob([buffer], { type: attachment.type });
            formData.append('file', blob, attachment.name);
            formData.append('user', userId);

            // 上传文件到Dify
            const uploadResponse = await fetch(`${difyBaseUrl}/files/upload`, {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${difyApiKey}`,
              },
              body: formData,
            });

            if (uploadResponse.ok) {
              const uploadResult = await uploadResponse.json();

              // 根据 Dify API 文档进行更精确的文件类型映射
              let fileType = "custom"; // 默认类型

              if (attachment.type.startsWith('image/')) {
                fileType = "image";
              } else if (attachment.type.startsWith('audio/')) {
                fileType = "audio";
              } else if (attachment.type.startsWith('video/')) {
                fileType = "video";
              } else if (
                attachment.type === 'application/pdf' ||
                attachment.type === 'text/plain' ||
                attachment.type === 'text/markdown' ||
                attachment.type === 'text/html' ||
                attachment.type === 'application/msword' ||
                attachment.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
                attachment.type === 'application/vnd.ms-excel' ||
                attachment.type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
                attachment.type === 'text/csv' ||
                attachment.type === 'message/rfc822' ||
                attachment.type === 'application/vnd.ms-outlook' ||
                attachment.type === 'application/vnd.ms-powerpoint' ||
                attachment.type === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
                attachment.type === 'application/xml' ||
                attachment.type === 'application/epub+zip'
              ) {
                fileType = "document";
              }

              files.push({
                type: fileType,
                transfer_method: 'local_file',
                upload_file_id: uploadResult.id
              });
              console.log("[Dify Chat] 文件上传成功:", {
                id: uploadResult.id,
                name: attachment.name,
                type: fileType,
                originalType: attachment.type
              });
            } else {
              console.error("[Dify Chat] 文件上传失败:", uploadResponse.status, await uploadResponse.text());
            }
          } catch (error) {
            console.error("[Dify Chat] 处理文件附件失败:", error);
          }
        }
      }
    }

    // 根据请求决定响应模式
    const isStreamMode = body.stream !== false; // 默认流式，除非明确指定为false

    // Dify Agent Chat App 不支持 blocking；这里统一用 streaming（即使前端不需要流式，也可在本服务端聚合后返回）
    const difyRequestBody = {
      inputs: {},
      query: query,
      response_mode: "streaming",
      user: userId,
      ...(body.conversation_id && { conversation_id: body.conversation_id }), // 如果有conversation_id则传递
      ...(files.length > 0 && { files }) // 如果有文件则传递
    };

    console.log("[Dify Chat] 发送到Dify:", JSON.stringify(difyRequestBody, null, 2));

    // 构建Dify API URL
    const targetUrl = `${difyBaseUrl}/chat-messages`;
    console.log("[Dify Chat] 目标URL:", targetUrl);

    // 发送请求到Dify，带重试机制
    let response: Response;
    let lastError: any;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        console.log(`[Dify Chat] 尝试第 ${attempt + 1} 次请求...`);

        response = await fetchWithTimeout(targetUrl, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${difyApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(difyRequestBody)
        }, DIFY_TIMEOUT_MS);

        // 请求成功，跳出重试循环
        break;

      } catch (error) {
        lastError = error;
        console.error(`[Dify Chat] 第 ${attempt + 1} 次请求失败:`, error);

        // 判断是否应该重试
        if (shouldRetry(error, attempt)) {
          const delayMs = RETRY_DELAYS[attempt] || RETRY_DELAYS[RETRY_DELAYS.length - 1];
          console.log(`[Dify Chat] ${delayMs}ms 后进行第 ${attempt + 2} 次重试...`);
          await delay(delayMs);
          continue;
        } else {
          // 不应该重试的错误，直接抛出
          throw error;
        }
      }
    }

    // 如果所有重试都失败了
    if (!response!) {
      console.error(`[Dify Chat] 所有 ${MAX_RETRIES + 1} 次请求都失败了`);
      throw lastError || new Error('所有重试都失败了');
    }

    console.log("[Dify Chat] Dify响应状态:", response.status, response.statusText);

    if (!response.ok) {
      const errorText = await response.text();
      console.error("[Dify Chat] Dify API错误:", errorText);
      return NextResponse.json(
        { error: `Dify API错误: ${response.status} - ${errorText}` },
        { status: response.status }
      );
    }

    // 根据响应模式处理
    if (isStreamMode) {
      console.log("[Dify Chat] 处理流式响应");
      let streamedAnswerBuffer = '';
      let streamedThinkingBuffer = '';
      let primaryAnswerEventType: 'message' | 'agent_message' | null = null;
      const sseDecoder = new TextDecoder();
      let pendingSSELine = '';
      
      // 创建转换流，将Dify格式转换为OpenAI格式
      const transformStream = new TransformStream({
        transform(chunk, controller) {
          pendingSSELine += sseDecoder.decode(chunk, { stream: true });
          const lines = pendingSSELine.split('\n');
          pendingSSELine = lines.pop() || '';
          
          for (const line of lines) {
            if (line.startsWith('data: ') && line.length > 6) {
              try {
                const jsonStr = line.slice(6).trim();
                if (!jsonStr || jsonStr === '[DONE]') {
                  continue;
                }
                console.log('[Dify Chat] 原始JSON字符串:', jsonStr.substring(0, 200));

                let data;
                try {
                  data = JSON.parse(jsonStr);
                } catch (parseError) {
                  console.warn('[Dify Chat] JSON解析失败，跳过该SSE行:', parseError);
                  console.warn('[Dify Chat] 失败数据片段:', jsonStr.substring(0, 200));
                  continue;
                }
                console.log('[Dify Chat] 解析的数据:', data);
                console.log('[Dify Chat] 事件类型:', data.event);
                console.log('[Dify Chat] data.answer 类型:', typeof data.answer);
                console.log('[Dify Chat] data.answer 值:', data.answer);

                // 检查是否有其他可能包含内容的字段
                if (data.thought) {
                  console.log('[Dify Chat] data.thought 类型:', typeof data.thought);
                  console.log('[Dify Chat] data.thought 值:', data.thought);
                }

                // 转换Dify格式到OpenAI格式
                if ((data.event === 'message' || data.event === 'agent_message') && data.answer !== undefined) {
                  const answerEventType = data.event as 'message' | 'agent_message';
                  if (!primaryAnswerEventType) {
                    primaryAnswerEventType = answerEventType;
                    console.log(`[Dify Chat] 选择回答主事件通道: ${primaryAnswerEventType}`);
                  } else if (primaryAnswerEventType !== answerEventType) {
                    console.log(`[Dify Chat] 跳过重复回答事件通道: ${answerEventType} (主通道: ${primaryAnswerEventType})`);
                    continue;
                  }

                  // 处理文件和图片链接
                  const attachments: any[] = [];

                  // 检查是否有文件信息
                  if (data.files && Array.isArray(data.files)) {
                    for (const file of data.files) {
                      attachments.push({
                        id: file.id || Date.now().toString(),
                        name: file.name || 'file',
                        type: file.type || 'application/octet-stream',
                        size: file.size || 0,
                        url: file.url
                      });
                    }
                  }

                  // 检查消息中的图片链接
                  const imageRegex = /!\[.*?\]\((https?:\/\/[^\s\)]+)\)/g;
                  let match;
                  while ((match = imageRegex.exec(data.answer)) !== null) {
                    attachments.push({
                      id: Date.now().toString() + Math.random(),
                      name: 'image.jpg',
                      type: 'image/jpeg',
                      size: 0,
                      url: match[1]
                    });
                  }

                  // 检查消息中的文档下载链接
                  // 1. 检测Markdown格式的链接 [filename](url)
                  const markdownDocRegex = /\[([^\]]+\.(?:docx?|xlsx?|pptx?|pdf))\]\((https?:\/\/[^\s\)]+)\)/gi;
                  while ((match = markdownDocRegex.exec(data.answer)) !== null) {
                    const fileName = match[1];
                    const fileUrl = match[2];
                    const fileExtension = fileName.split('.').pop()?.toLowerCase();

                    let fileType = 'application/octet-stream';
                    if (fileExtension === 'docx' || fileExtension === 'doc') {
                      fileType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
                    } else if (fileExtension === 'xlsx' || fileExtension === 'xls') {
                      fileType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
                    } else if (fileExtension === 'pptx' || fileExtension === 'ppt') {
                      fileType = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
                    } else if (fileExtension === 'pdf') {
                      fileType = 'application/pdf';
                    }

                    attachments.push({
                      id: Date.now().toString() + Math.random(),
                      name: fileName,
                      type: fileType,
                      size: 0, // 无法获取文件大小，设为0
                      url: fileUrl
                    });
                  }

                  // 2. 检测纯文本格式的文档链接 (Dify格式)
                  const plainDocRegex = /(https?:\/\/[^\s]+\.(?:docx?|xlsx?|pptx?|pdf))/gi;
                  while ((match = plainDocRegex.exec(data.answer)) !== null) {
                    const fileUrl = match[1];
                    const fileName = fileUrl.split('/').pop() || 'document';
                    const fileExtension = fileName.split('.').pop()?.toLowerCase();

                    // 避免重复添加已经通过Markdown格式检测到的文件
                    const alreadyExists = attachments.some(att => att.url === fileUrl);
                    if (alreadyExists) continue;

                    let fileType = 'application/octet-stream';
                    if (fileExtension === 'docx' || fileExtension === 'doc') {
                      fileType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
                    } else if (fileExtension === 'xlsx' || fileExtension === 'xls') {
                      fileType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
                    } else if (fileExtension === 'pptx' || fileExtension === 'ppt') {
                      fileType = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
                    } else if (fileExtension === 'pdf') {
                      fileType = 'application/pdf';
                    }

                    attachments.push({
                      id: Date.now().toString() + Math.random(),
                      name: fileName,
                      type: fileType,
                      size: 0, // 无法获取文件大小，设为0
                      url: fileUrl
                    });
                  }

                  // 确保内容是字符串；当开启 THINK 时先拆分思考/回答，再分别做增量去重
                  const rawContentString = typeof data.answer === 'string'
                    ? data.answer
                    : data.answer ? JSON.stringify(data.answer) : '';
                  const extractedChunk = enableThinking
                    ? extractThinkPayloadFromText(rawContentString)
                    : { thinking: '', answer: rawContentString, hasThinkMarker: false };
                  const hasCompleteThinkInChunk = extractedChunk.hasThinkMarker && hasCompleteThinkSegment(rawContentString);

                  let thinkingDelta = '';
                  if (enableThinking && extractedChunk.thinking && hasCompleteThinkInChunk) {
                    const thinkingAppend = appendStreamDelta(streamedThinkingBuffer, extractedChunk.thinking);
                    streamedThinkingBuffer = thinkingAppend.next;
                    thinkingDelta = thinkingAppend.delta;
                  }

                  const answerSource = extractedChunk.hasThinkMarker
                    ? (hasCompleteThinkInChunk ? extractedChunk.answer : '')
                    : rawContentString;
                  const answerAppend = appendStreamDelta(streamedAnswerBuffer, answerSource);
                  streamedAnswerBuffer = answerAppend.next;
                  const contentString = answerAppend.delta;
                  if (!contentString && !thinkingDelta && attachments.length === 0) {
                    continue;
                  }

                  const deltaPayload: Record<string, any> = {};
                  if (thinkingDelta) {
                    deltaPayload.thinking = thinkingDelta;
                  }
                  if (contentString) {
                    deltaPayload.content = contentString;
                  }
                  if (attachments.length > 0) {
                    deltaPayload.attachments = attachments;
                  }

                  const openaiFormat = {
                    id: data.message_id || 'dify-msg',
                    object: 'chat.completion.chunk',
                    created: Math.floor(Date.now() / 1000),
                    model: 'dify-agent',
                    conversation_id: data.conversation_id, // 包含conversation_id
                    attachments: attachments.length > 0 ? attachments : undefined,
                    choices: [{
                      index: 0,
                      delta: deltaPayload,
                      finish_reason: null
                    }]
                  };
                  
                  controller.enqueue(
                    new TextEncoder().encode(`data: ${JSON.stringify(openaiFormat)}\n\n`)
                  );
                }

                // 处理 agent_thought：优先作为 thinking 通道输出，并附带可解析附件
                if (data.event === 'agent_thought' && data.thought) {
                  console.log('[Dify Chat] 检查agent_thought中的文档链接:', data.thought);

                  const thoughtText = toSafeText(data.thought);
                  const parsedThought = enableThinking ? extractThinkPayloadFromText(thoughtText) : { thinking: '', answer: thoughtText, hasThinkMarker: false };
                  const thoughtHasCompleteThink = parsedThought.hasThinkMarker && hasCompleteThinkSegment(thoughtText);
                  const thinkingText = enableThinking
                    ? (parsedThought.hasThinkMarker
                      ? (thoughtHasCompleteThink ? parsedThought.thinking : '')
                      : (parsedThought.thinking || sanitizeThinkText(thoughtText)))
                    : '';

                  // 检查 thought 中的文档下载链接
                  const attachments: any[] = [];
                  let match;

                  // 1. 检测 Markdown 格式链接 [filename](url)
                  const markdownDocRegex = /\[([^\]]+\.(?:docx?|xlsx?|pptx?|pdf))\]\((https?:\/\/[^\s\)]+)\)/gi;
                  while ((match = markdownDocRegex.exec(thoughtText)) !== null) {
                    const fileName = match[1];
                    const fileUrl = match[2];
                    const fileExtension = fileName.split('.').pop()?.toLowerCase();

                    let fileType = 'application/octet-stream';
                    if (fileExtension === 'docx' || fileExtension === 'doc') {
                      fileType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
                    } else if (fileExtension === 'xlsx' || fileExtension === 'xls') {
                      fileType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
                    } else if (fileExtension === 'pptx' || fileExtension === 'ppt') {
                      fileType = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
                    } else if (fileExtension === 'pdf') {
                      fileType = 'application/pdf';
                    }

                    attachments.push({
                      id: Date.now().toString() + Math.random(),
                      name: fileName,
                      type: fileType,
                      size: 0,
                      url: fileUrl
                    });
                  }

                  // 2. 检测纯文本格式链接
                  const plainDocRegex = /(https?:\/\/[^\s]+\.(?:docx?|xlsx?|pptx?|pdf))/gi;
                  while ((match = plainDocRegex.exec(thoughtText)) !== null) {
                    const fileUrl = match[1];
                    const fileName = fileUrl.split('/').pop() || 'document';
                    const fileExtension = fileName.split('.').pop()?.toLowerCase();

                    // 避免重复添加已经通过Markdown格式检测到的文件
                    const alreadyExists = attachments.some(att => att.url === fileUrl);
                    if (alreadyExists) continue;

                    let fileType = 'application/octet-stream';
                    if (fileExtension === 'docx' || fileExtension === 'doc') {
                      fileType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
                    } else if (fileExtension === 'xlsx' || fileExtension === 'xls') {
                      fileType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
                    } else if (fileExtension === 'pptx' || fileExtension === 'ppt') {
                      fileType = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
                    } else if (fileExtension === 'pdf') {
                      fileType = 'application/pdf';
                    }

                    attachments.push({
                      id: Date.now().toString() + Math.random(),
                      name: fileName,
                      type: fileType,
                      size: 0,
                      url: fileUrl
                    });
                  }

                  // agent_thought 优先给前端 thinking 渠道（按智能体开关）
                  if (thinkingText || attachments.length > 0) {
                    let thinkingDelta = '';
                    if (thinkingText) {
                      const thinkingAppend = appendStreamDelta(streamedThinkingBuffer, thinkingText);
                      streamedThinkingBuffer = thinkingAppend.next;
                      thinkingDelta = thinkingAppend.delta;
                    }
                    const thoughtFormat = {
                      id: data.message_id || 'dify-msg',
                      object: 'chat.completion.chunk',
                      created: Math.floor(Date.now() / 1000),
                      model: 'dify-agent',
                      conversation_id: data.conversation_id,
                      choices: [{
                        index: 0,
                        delta: {
                          ...(enableThinking && thinkingDelta ? { thinking: thinkingDelta } : {}),
                          ...(attachments.length > 0 ? { attachments } : {})
                        },
                        finish_reason: null
                      }]
                    };

                    if ((enableThinking && thinkingDelta) || attachments.length > 0) {
                      controller.enqueue(
                        new TextEncoder().encode(`data: ${JSON.stringify(thoughtFormat)}\n\n`)
                      );
                    }
                  }
                }

                // 处理错误事件
                if (data.event === 'error') {
                  console.log('[Dify Chat] 错误事件:', data);

                  // 解析错误信息
                  let errorMessage = '服务出现错误，请稍后重试';
                  let errorDetails = '';

                  if (data.message) {
                    // 解析具体的错误信息
                    if (data.message.includes('该令牌额度已用尽')) {
                      errorMessage = 'API令牌额度已用尽';
                      errorDetails = '请检查您的API密钥余额，或联系管理员充值';
                    } else if (data.message.includes('API request failed with status code 401')) {
                      errorMessage = 'API认证失败';
                      errorDetails = '请检查API密钥是否正确配置';
                    } else if (data.message.includes('API request failed with status code 429')) {
                      errorMessage = '请求频率过高';
                      errorDetails = '请稍后再试，或升级您的API计划';
                    } else if (data.message.includes('invalid_param')) {
                      errorMessage = '参数错误';
                      errorDetails = '请求参数不正确，请检查输入内容';
                    } else {
                      errorMessage = '服务处理失败';
                      errorDetails = data.message.length > 200 ? data.message.substring(0, 200) + '...' : data.message;
                    }
                  }

                  // 发送错误消息
                  const errorFormat = {
                    id: data.message_id || 'dify-error',
                    object: 'chat.completion.chunk',
                    created: Math.floor(Date.now() / 1000),
                    model: 'dify-agent',
                    conversation_id: data.conversation_id,
                    choices: [{
                      index: 0,
                      delta: {
                        content: `❌ **${errorMessage}**\n\n${errorDetails}\n\n---\n*错误代码: ${data.code || 'unknown'}*`
                      },
                      finish_reason: null
                    }]
                  };

                  controller.enqueue(
                    new TextEncoder().encode(`data: ${JSON.stringify(errorFormat)}\n\n`)
                  );

                  // 不立即结束流，让其他机制处理结束
                  // 这样可以避免影响超时动画等功能
                  return; // 错误处理完成，不继续处理其他事件
                }

                // 处理 workflow_finished：兼容 outputs 路径并拆分 THINK/ANSWER
                if (data.event === 'workflow_finished' && resolveWorkflowOutputs(data)) {
                  const workflowOutputs = resolveWorkflowOutputs(data);
                  console.log('[Dify Chat] workflow_finished事件，outputs:', workflowOutputs);

                  const rawFinalAnswer = resolveWorkflowAnswer(data);
                  const extracted = enableThinking
                    ? extractThinkPayloadFromText(rawFinalAnswer)
                    : { thinking: '', answer: rawFinalAnswer, hasThinkMarker: false };
                  console.log('[Dify Chat] workflow THINK拆分结果:', {
                    hasThinkMarker: extracted.hasThinkMarker,
                    thinkingLen: extracted.thinking.length,
                    answerLen: extracted.answer.length,
                    thinkingPreview: toSafeText(extracted.thinking).slice(0, 120),
                    answerPreview: toSafeText(extracted.answer).slice(0, 120),
                  });
                  const conversationId = data.conversation_id || data.data?.conversation_id;
                  const messageId = data.message_id || data.data?.message_id;

                  let thinkingDelta = '';
                  if (enableThinking && extracted.thinking) {
                    const thinkingAppend = appendStreamDelta(streamedThinkingBuffer, extracted.thinking);
                    streamedThinkingBuffer = thinkingAppend.next;
                    thinkingDelta = thinkingAppend.delta;
                  }

                  if (thinkingDelta) {
                    const thinkingFormat = {
                      id: messageId || 'dify-msg',
                      object: 'chat.completion.chunk',
                      created: Math.floor(Date.now() / 1000),
                      model: 'dify-agent',
                      conversation_id: conversationId,
                      choices: [{
                        index: 0,
                        delta: {
                          thinking: thinkingDelta
                        },
                        finish_reason: null
                      }]
                    };

                    controller.enqueue(
                      new TextEncoder().encode(`data: ${JSON.stringify(thinkingFormat)}\n\n`)
                    );
                  }

                  const finalAnswer = extracted.hasThinkMarker ? extracted.answer : rawFinalAnswer;
                  const answerAppend = appendStreamDelta(streamedAnswerBuffer, finalAnswer);
                  streamedAnswerBuffer = answerAppend.next;
                  const workflowAnswerToSend = answerAppend.delta;
                  if (workflowAnswerToSend) {
                    const answerFormat = {
                      id: messageId || 'dify-msg',
                      object: 'chat.completion.chunk',
                      created: Math.floor(Date.now() / 1000),
                      model: 'dify-agent',
                      conversation_id: conversationId,
                      choices: [{
                        index: 0,
                        delta: {
                          content: workflowAnswerToSend
                        },
                        finish_reason: null
                      }]
                    };

                    controller.enqueue(
                      new TextEncoder().encode(`data: ${JSON.stringify(answerFormat)}\n\n`)
                    );
                  } else if (finalAnswer) {
                    console.log('[Dify Chat] workflow答案已在前序事件输出，跳过重复补发');
                  }
                }

                if (data.event === 'message_end' || data.event === 'agent_message_end' || data.event === 'workflow_finished') {
                  console.log('[Dify Chat] 结束事件:', data.event);
                  const streamConversationId = data.conversation_id || data.data?.conversation_id;
                  const streamMessageId = data.message_id || data.data?.message_id;

                  const endFormat = {
                    id: streamMessageId || 'dify-msg',
                    object: 'chat.completion.chunk',
                    created: Math.floor(Date.now() / 1000),
                    model: 'dify-agent',
                    conversation_id: streamConversationId, // 包含conversation_id
                    choices: [{
                      index: 0,
                      delta: {},
                      finish_reason: 'stop'
                    }]
                  };
                  
                  controller.enqueue(
                    new TextEncoder().encode(`data: ${JSON.stringify(endFormat)}\n\n`)
                  );
                  controller.enqueue(
                    new TextEncoder().encode(`data: [DONE]\n\n`)
                  );
                }
              } catch (e) {
                console.warn("[Dify Chat] 解析SSE数据失败:", e);
                console.warn("[Dify Chat] 原始数据:", line.slice(6).substring(0, 200));
              }
            }
          }
        }
      });

      return new Response(response.body?.pipeThrough(transformStream), {
        status: response.status,
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        },
      });
    } else {
      // 阻塞模式：读取Dify的SSE并聚合成OpenAI格式返回（对外保持兼容）
      console.log("[Dify Chat] 处理阻塞响应（聚合streaming）");

      try {
        const reader = response.body?.getReader();
        if (!reader) {
          throw new Error("无法读取响应流");
        }

        const decoder = new TextDecoder();
        let buffer = "";
        let fullAnswer = "";
        let conversationIdFromStream: string | undefined;
        let messageIdFromStream: string | undefined;
        let messageFiles: any[] = [];
        let streamError: any | null = null;
        let shouldStop = false;

        try {
          while (!shouldStop) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() || "";

            for (const line of lines) {
              const trimmedLine = line.trim();
              if (!trimmedLine.startsWith("data: ")) continue;

              const dataStr = trimmedLine.slice(6).trim();
              if (!dataStr || dataStr === "[DONE]") continue;

              let data: any;
              try {
                data = JSON.parse(dataStr);
              } catch {
                continue;
              }

              if (data?.event === "error") {
                streamError = data;
                shouldStop = true;
                break;
              }

              if (data?.event === "message" || data?.event === "agent_message") {
                if (data?.answer !== undefined) {
                  const answerChunk = typeof data.answer === "string" ? data.answer : String(data.answer);
                  fullAnswer += answerChunk;
                }

                if (data?.conversation_id || data?.data?.conversation_id) {
                  conversationIdFromStream = data?.conversation_id || data?.data?.conversation_id;
                }
                if (data?.message_id || data?.data?.message_id) {
                  messageIdFromStream = data?.message_id || data?.data?.message_id;
                }

                if (Array.isArray(data?.files)) {
                  messageFiles = data.files;
                }
              }

              if (data?.event === "message_end" || data?.event === "agent_message_end" || data?.event === "workflow_finished") {
                if (data?.event === "workflow_finished" && !fullAnswer) {
                  const rawFinalAnswer = resolveWorkflowAnswer(data)
                  const extracted = enableThinking
                    ? extractThinkPayloadFromText(rawFinalAnswer)
                    : { thinking: '', answer: rawFinalAnswer, hasThinkMarker: false }
                  const finalAnswer = extracted.hasThinkMarker
                    ? (extracted.answer || extracted.thinking)
                    : rawFinalAnswer

                  if (finalAnswer) {
                    fullAnswer = finalAnswer
                  }
                }

                if (data?.conversation_id || data?.data?.conversation_id) {
                  conversationIdFromStream = data?.conversation_id || data?.data?.conversation_id;
                }
                if (data?.message_id || data?.data?.message_id) {
                  messageIdFromStream = data?.message_id || data?.data?.message_id;
                }
                if (Array.isArray(data?.files)) {
                  messageFiles = data.files;
                }

                shouldStop = true;
                break;
              }
            }
          }
        } finally {
          try {
            await reader.cancel()
          } catch {
            // ignore
          }
          reader.releaseLock();
        }

        if (streamError) {
          return NextResponse.json(
            { error: `Dify API错误: ${streamError?.status || 400} - ${JSON.stringify(streamError)}` },
            { status: streamError?.status || 400 }
          );
        }

        // 转换为OpenAI格式
        const openaiResponse = {
          id: messageIdFromStream || `dify-${Date.now()}`,
          object: 'chat.completion',
          created: Math.floor(Date.now() / 1000),
          model: 'dify-agent',
          conversation_id: conversationIdFromStream,
          choices: [{
            index: 0,
            message: {
              role: 'assistant',
              content: fullAnswer || '',
              attachments: messageFiles || []
            },
            finish_reason: 'stop'
          }],
          usage: {
            prompt_tokens: 0,
            completion_tokens: 0,
            total_tokens: 0
          }
        };

        return NextResponse.json(openaiResponse);
      } catch (parseError) {
        console.error("[Dify Chat] 解析阻塞响应失败:", parseError);
        return NextResponse.json(
          { error: "解析响应失败" },
          { status: 500 }
        );
      }
    }

  } catch (error) {
    console.error("[Dify Chat] 错误:", error);

    // 根据错误类型返回不同的错误信息
    let errorMessage = "服务暂时不可用，请稍后重试";
    let statusCode = 500;

    if ((error as any).name === 'AbortError') {
      errorMessage = "请求超时（10分钟），Dify服务响应时间过长。如果您在使用复杂任务，请稍后重试";
      statusCode = 408; // Request Timeout
    } else if (error.message?.includes('fetch')) {
      errorMessage = "无法连接到Dify服务，请检查网络连接";
      statusCode = 503; // Service Unavailable
    } else if (error.status === 401) {
      errorMessage = "Dify API密钥无效，请检查配置";
      statusCode = 401;
    } else if (error.status === 429) {
      errorMessage = "请求过于频繁，请稍后重试";
      statusCode = 429;
    }

    return NextResponse.json(
      {
        error: errorMessage,
        details: error instanceof Error ? error.message : String(error),
        retries_attempted: MAX_RETRIES + 1,
        timeout_seconds: DIFY_TIMEOUT_MS / 1000
      },
      { status: statusCode }
    );
  }
}

export async function OPTIONS(req: NextRequest) {
  return new Response(null, {
    status: 200,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}

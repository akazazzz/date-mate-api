// 后端 API 服务器示例
// 使用方法：
// 1. npm install express cors openai dotenv
// 2. 创建 .env 文件，设置 OPENAI_API_KEY=your-key-here
// 3. node server-example.js

// 立即测试日志输出
process.stdout.write('\n=== SERVER STARTING ===\n');
process.stdout.write(`Node version: ${process.version}\n`);
process.stdout.write(`Working directory: ${process.cwd()}\n`);

const express = require('express');
const cors = require('cors');
const axios = require('axios');
require('dotenv').config();

process.stdout.write('=== MODULES LOADED ===\n');

const app = express();

// 最早期日志中间件 - 在所有其他中间件之前
app.use((req, res, next) => {
  process.stdout.write(`\n[EARLY] ${req.method} ${req.path}\n`);
  process.stdout.write(`[EARLY] Headers: ${JSON.stringify(req.headers)}\n`);
  process.stdout.write(`[EARLY] Content-Type: ${req.headers['content-type']}\n`);
  process.stdout.write(`[EARLY] Content-Length: ${req.headers['content-length']}\n`);
  // 强制刷新输出
  if (process.stdout.isTTY) {
    process.stdout.write('\x1b[0m'); // 重置颜色
  }
  next();
});

// 中间件
app.use(cors());

// 添加原始 body 解析中间件来调试
app.use(express.raw({ type: 'application/json', limit: '10mb' }));

// 手动解析 JSON，添加错误处理
app.use((req, res, next) => {
  if (req.method === 'POST' && req.headers['content-type']?.includes('application/json')) {
    try {
      const bodyStr = req.body.toString('utf8');
      process.stdout.write(`[BODY PARSER] Raw body length: ${bodyStr.length}\n`);
      process.stdout.write(`[BODY PARSER] Raw body first 200 chars: ${bodyStr.substring(0, 200)}\n`);
      req.body = JSON.parse(bodyStr);
      process.stdout.write(`[BODY PARSER] Parsed successfully\n`);
    } catch (e) {
      process.stdout.write(`[BODY PARSER] Parse error: ${e.message}\n`);
      return res.status(400).json({ success: false, error: 'Invalid JSON: ' + e.message });
    }
  }
  next();
});

// JSON 解析后的日志
app.use((req, res, next) => {
  if (req.method === 'POST' && req.path === '/api/generate-plan') {
    process.stdout.write(`[AFTER JSON] Body received: ${JSON.stringify(Object.keys(req.body || {}))}\n`);
  }
  next();
});

// 添加错误处理中间件来捕获 JSON 解析错误
app.use((err, req, res, next) => {
  process.stdout.write(`[ERROR MIDDLEWARE] ${err.message}\n`);
  process.stdout.write(`[ERROR MIDDLEWARE] Stack: ${err.stack}\n`);
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    process.stdout.write('ERROR: JSON parse error\n');
    return res.status(400).json({ success: false, error: 'Invalid JSON' });
  }
  next();
});

// 请求日志中间件 - 使用 process.stdout.write 确保立即输出
app.use((req, res, next) => {
  const logMsg = `[${new Date().toISOString()}] ${req.method} ${req.path}\n`;
  process.stdout.write(logMsg);
  next();
});

// OpenAI API 配置
const OPENAI_API_KEY = String(process.env.OPENAI_API_KEY || '').trim();
const OPENAI_API_URL = 'https://api.openai.com/v1/chat/completions';

if (!OPENAI_API_KEY) {
  process.stdout.write('ERROR: OPENAI_API_KEY is not set. Create .env with OPENAI_API_KEY=your-key (see .env.example)\n');
}

// 共用：获取代理配置（与 generate-plan 一致，含 macOS 系统代理检测）
function getProxyConfig() {
  let proxyConfig = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy;
  if (!proxyConfig) {
    try {
      const { execSync } = require('child_process');
      const httpsOutput = execSync('networksetup -getsecurewebproxy "Wi-Fi" 2>/dev/null', { encoding: 'utf8' });
      const lines = httpsOutput.split('\n');
      let httpsEnabled = false, httpsProxy = '', httpsPort = '';
      for (const line of lines) {
        if (line.includes('Enabled: Yes')) httpsEnabled = true;
        else if (line.includes('Server:')) httpsProxy = line.split('Server:')[1].trim();
        else if (line.includes('Port:')) httpsPort = line.split('Port:')[1].trim();
      }
      if (httpsEnabled && httpsProxy && httpsPort) {
        proxyConfig = `http://${httpsProxy}:${httpsPort}`;
      }
    } catch (e) { /* ignore */ }
  }
  return proxyConfig;
}

// 共用：调用 OpenAI（与 generate-plan 相同的代理与 axios 配置，供 next-move 使用）
async function callOpenAI(requestBody) {
  const https = require('https');
  const dns = require('dns');
  const proxyConfig = getProxyConfig();
  const axiosConfig = {
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${OPENAI_API_KEY}`
    },
    timeout: 120000,
    lookup: dns.lookup,
    httpsAgent: new https.Agent({ keepAlive: true, timeout: 30000, rejectUnauthorized: true })
  };
  if (proxyConfig) {
    const { HttpsProxyAgent } = require('https-proxy-agent');
    const { HttpProxyAgent } = require('http-proxy-agent');
    axiosConfig.httpsAgent = new HttpsProxyAgent(proxyConfig);
    axiosConfig.httpAgent = new HttpProxyAgent(proxyConfig);
  }
  return await axios.post(OPENAI_API_URL, requestBody, axiosConfig);
}

// 健康检查
app.get('/health', (req, res) => {
  process.stdout.write('[HEALTH CHECK] GET /health\n');
  res.json({ status: 'ok', message: 'API server is running' });
});

// 原始请求测试端点 - 定义在所有中间件之后
app.post('/test-raw', (req, res) => {
  process.stdout.write('\n[TEST RAW] POST /test-raw - REACHED!\n');
  process.stdout.write(`[TEST RAW] Method: ${req.method}\n`);
  process.stdout.write(`[TEST RAW] Path: ${req.path}\n`);
  process.stdout.write(`[TEST RAW] Headers: ${JSON.stringify(req.headers)}\n`);
  process.stdout.write(`[TEST RAW] Body type: ${typeof req.body}\n`);
  process.stdout.write(`[TEST RAW] Body: ${JSON.stringify(req.body)}\n`);
  res.json({ success: true, message: 'Raw test endpoint works', received: true });
});

// 生成计划 API
app.post('/api/generate-plan', async (req, res) => {
  process.stdout.write('\n=== ROUTE HANDLER: POST /api/generate-plan ===\n');
  process.stdout.write(`Body type: ${typeof req.body}\n`);
  process.stdout.write(`Body keys: ${JSON.stringify(Object.keys(req.body || {}))}\n`);
  try {
    const { systemPrompt, userPrompt } = req.body;
    
    process.stdout.write(`Request body keys: ${JSON.stringify(Object.keys(req.body))}\n`);
    process.stdout.write(`systemPrompt present: ${!!systemPrompt}\n`);
    process.stdout.write(`userPrompt present: ${!!userPrompt}\n`);
    
    if (!systemPrompt || !userPrompt) {
      process.stdout.write('ERROR: Missing required parameters\n');
      return res.status(400).json({
        success: false,
        error: 'systemPrompt and userPrompt are required'
      });
    }

    process.stdout.write('OK: Parameters validated, starting plan generation\n');
    process.stdout.write(`Using model: ${process.env.AI_MODEL || 'gpt-4'}\n`);
    process.stdout.write(`API Key present: ${!!process.env.OPENAI_API_KEY}\n`);
    process.stdout.write(`API Key prefix: ${process.env.OPENAI_API_KEY ? process.env.OPENAI_API_KEY.substring(0, 10) + '...' : 'NOT SET'}\n`);
    
    // Call OpenAI API using native fetch (bypass SDK to avoid encoding issues)
    process.stdout.write('Preparing to call OpenAI API...\n');
    
    // 确保所有参数都是正确的类型和编码
    const model = String(process.env.AI_MODEL || 'gpt-4').trim();
    const temperature = parseFloat(process.env.AI_TEMPERATURE || '0.7');
    const maxTokens = parseInt(process.env.AI_MAX_TOKENS || '2500');
    
    // 确保 prompt 是有效的 UTF-8 字符串
    const systemPromptStr = typeof systemPrompt === 'string' ? systemPrompt : String(systemPrompt);
    const userPromptStr = typeof userPrompt === 'string' ? userPrompt : String(userPrompt);
    
    process.stdout.write(`API parameters: ${JSON.stringify({ model, temperature, maxTokens })}\n`);
    process.stdout.write(`systemPrompt length: ${systemPromptStr.length}\n`);
    process.stdout.write(`userPrompt length: ${userPromptStr.length}\n`);
    
    // 构建请求体，确保所有字符串都是纯 ASCII
    // OpenAI 要求：如果使用 response_format: json_object，messages 中必须包含 "json" 这个词
    const systemPromptWithJson = systemPromptStr.includes('json') ? systemPromptStr : systemPromptStr + '\n\nIMPORTANT: You must respond with valid JSON only.';
    const requestBody = {
      model: model,
      messages: [
        { role: 'system', content: systemPromptWithJson },
        { role: 'user', content: userPromptStr }
      ],
      temperature: temperature,
      max_tokens: maxTokens,
      response_format: { type: 'json_object' }
    };
    
    process.stdout.write(`Request body model: ${requestBody.model}\n`);
    process.stdout.write(`Request body messages count: ${requestBody.messages.length}\n`);
    process.stdout.write(`Authorization header length: ${OPENAI_API_KEY.length}\n`);
    
    let response;
    try {
      process.stdout.write('Calling OpenAI API with axios...\n');
      process.stdout.write(`API URL: ${OPENAI_API_URL}\n`);
      
      // 测试网络连接
      try {
        const https = require('https');
        const testUrl = new URL(OPENAI_API_URL);
        process.stdout.write(`Testing connection to ${testUrl.hostname}:${testUrl.port || 443}...\n`);
      } catch (e) {
        process.stdout.write(`URL parse error: ${e.message}\n`);
      }
      
      // 检查是否需要使用代理（从环境变量或系统设置）
      let proxyConfig = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy;
      
      // 如果没有设置环境变量，尝试从系统设置读取（macOS）
      if (!proxyConfig) {
        try {
          const { execSync } = require('child_process');
          // 检查安全代理（HTTPS）
          const httpsOutput = execSync('networksetup -getsecurewebproxy "Wi-Fi" 2>/dev/null', { encoding: 'utf8' });
          process.stdout.write(`System proxy check output: ${httpsOutput}\n`);
          
          const lines = httpsOutput.split('\n');
          let httpsEnabled = false;
          let httpsProxy = '';
          let httpsPort = '';
          
          for (const line of lines) {
            if (line.includes('Enabled: Yes')) {
              httpsEnabled = true;
            } else if (line.includes('Server:')) {
              httpsProxy = line.split('Server:')[1].trim();
            } else if (line.includes('Port:')) {
              httpsPort = line.split('Port:')[1].trim();
            }
          }
          
          if (httpsEnabled && httpsProxy && httpsPort) {
            proxyConfig = `http://${httpsProxy}:${httpsPort}`;
            process.stdout.write(`Detected system HTTPS proxy: ${proxyConfig}\n`);
          } else {
            process.stdout.write(`Proxy not enabled or incomplete: enabled=${httpsEnabled}, proxy=${httpsProxy}, port=${httpsPort}\n`);
          }
        } catch (e) {
          process.stdout.write(`Error detecting system proxy: ${e.message}\n`);
          process.stdout.write(`Error stack: ${e.stack}\n`);
        }
      }
      
      if (proxyConfig) {
        process.stdout.write(`Using proxy: ${proxyConfig}\n`);
      } else {
        process.stdout.write('No proxy configured, trying direct connection\n');
      }
      
      // 使用 dns.lookup 来解析域名（使用系统 DNS）
      const dns = require('dns');
      const https = require('https');
      const url = require('url');
      
      const apiUrl = new URL(OPENAI_API_URL);
      process.stdout.write(`Resolving DNS for ${apiUrl.hostname}...\n`);
      
      // 先解析 DNS
      const addresses = await new Promise((resolve, reject) => {
        dns.lookup(apiUrl.hostname, { all: true }, (err, addresses) => {
          if (err) reject(err);
          else resolve(addresses);
        });
      });
      
      process.stdout.write(`DNS resolved: ${JSON.stringify(addresses)}\n`);
      
      const axiosConfig = {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${OPENAI_API_KEY}`
        },
        timeout: 120000, // 120 秒超时
        // 使用系统 DNS 解析
        lookup: dns.lookup,
        // 增加连接超时
        httpsAgent: new https.Agent({
          keepAlive: true,
          timeout: 30000, // 30 秒连接超时
          rejectUnauthorized: true
        })
      };
      
      // 如果设置了代理，添加代理配置
      if (proxyConfig) {
        const { HttpsProxyAgent } = require('https-proxy-agent');
        const { HttpProxyAgent } = require('http-proxy-agent');
        axiosConfig.httpsAgent = new HttpsProxyAgent(proxyConfig);
        axiosConfig.httpAgent = new HttpProxyAgent(proxyConfig);
        process.stdout.write(`Proxy agents configured\n`);
      }
      
      response = await axios.post(OPENAI_API_URL, requestBody, axiosConfig);
      
      process.stdout.write('OpenAI API call successful\n');
      
      const content = response.data.choices[0].message.content;
      
      console.log('Plan generated successfully');
      
      res.json({
        success: true,
        content: content
      });
    } catch (apiError) {
      process.stdout.write(`ERROR: OpenAI API call failed: ${apiError.message}\n`);
      if (apiError.response) {
        process.stdout.write(`Response status: ${apiError.response.status}\n`);
        process.stdout.write(`Response data: ${JSON.stringify(apiError.response.data)}\n`);
      }
      throw apiError; // 重新抛出，让外层 catch 处理
    }
  } catch (error) {
    process.stdout.write('\n========== ERROR OCCURRED ==========\n');
    process.stdout.write(`Error type: ${error.constructor.name}\n`);
    process.stdout.write(`Error message: ${error.message}\n`);
    process.stdout.write(`Error status: ${error.status}\n`);
    process.stdout.write(`Error code: ${error.code}\n`);
    process.stdout.write(`Error type field: ${error.type}\n`);
    process.stdout.write(`Error stack: ${error.stack}\n`);
    try {
      process.stdout.write(`Full error object: ${JSON.stringify(error, Object.getOwnPropertyNames(error), 2)}\n`);
    } catch (e) {
      process.stdout.write(`Cannot stringify error: ${e.message}\n`);
    }
    process.stdout.write('=====================================\n\n');
    
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to generate plan',
      details: error.status ? `Status: ${error.status}, Code: ${error.code}` : undefined
    });
  }
});

// Next Move API（下一次约会建议 + 送礼建议 + 聊天话术 + 推进策略）- 成本优化：temperature=0.6, max_tokens=350
app.post('/api/next-move', async (req, res) => {
  process.stdout.write('\n=== ROUTE HANDLER: POST /api/next-move ===\n');
  try {
    const { systemPrompt, userPrompt } = req.body;
    if (!systemPrompt || !userPrompt) {
      return res.status(400).json({
        success: false,
        error: 'systemPrompt and userPrompt are required'
      });
    }
    const model = String(process.env.AI_MODEL || 'gpt-4').trim();
    const temperature = 0.6;
    const maxTokens = 350;
    const systemPromptStr = typeof systemPrompt === 'string' ? systemPrompt : String(systemPrompt);
    const userPromptStr = typeof userPrompt === 'string' ? userPrompt : String(userPrompt);
    const systemPromptWithJson = systemPromptStr.includes('json') ? systemPromptStr : systemPromptStr + '\n\nIMPORTANT: You must respond with valid JSON only.';
    const requestBody = {
      model: model,
      messages: [
        { role: 'system', content: systemPromptWithJson },
        { role: 'user', content: userPromptStr }
      ],
      temperature: temperature,
      max_tokens: maxTokens,
      response_format: { type: 'json_object' }
    };
    const response = await callOpenAI(requestBody);
    const content = response.data.choices[0].message.content;
    res.json({ success: true, content: content });
  } catch (error) {
    const msg = error.message || String(error);
    const code = error.code || '';
    const status = error.response && error.response.status;
    const data = error.response && error.response.data;
    process.stdout.write(`Next-move API error: ${msg}\n`);
    if (code) process.stdout.write(`  code: ${code}\n`);
    if (status) process.stdout.write(`  HTTP status: ${status}\n`);
    if (data) process.stdout.write(`  response: ${JSON.stringify(data)}\n`);
    if (!OPENAI_API_KEY) process.stdout.write('  (OPENAI_API_KEY is empty - check .env)\n');
    res.status(500).json({
      success: false,
      error: msg || (data && data.error && data.error.message) || 'Failed to generate next move'
    });
  }
});

// 启动服务器
const PORT = process.env.PORT || 3000;

// 打印注册的路由（用于调试）- 使用安全的方式
process.stdout.write('\n=== REGISTERED ROUTES ===\n');
process.stdout.write('POST /test-raw\n');
process.stdout.write('GET /health\n');
process.stdout.write('POST /api/generate-plan\n');
process.stdout.write('POST /api/next-move\n');
process.stdout.write('========================\n\n');

app.listen(PORT, () => {
  process.stdout.write(`\n🚀 API server running on http://localhost:${PORT}\n`);
  process.stdout.write(`📝 Health check: http://localhost:${PORT}/health\n`);
  process.stdout.write(`🤖 API endpoint: http://localhost:${PORT}/api/generate-plan\n`);
  process.stdout.write(`🧪 Test endpoint: http://localhost:${PORT}/test-raw\n`);
  process.stdout.write(`\nReady to receive requests...\n\n`);
});

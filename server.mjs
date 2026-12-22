
import express from 'express';
import { createProxyMiddleware } from 'http-proxy-middleware';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

const PORT = Number(process.env.PORT || 3000);

const CORE_TARGET =
  process.env.WM_AI_CORE_TARGET ||
  'https://ai-web-api.wmenc.co.kr';

const distPath = path.join(__dirname, 'dist');

app.disable('x-powered-by');

// Render 서버 상태 확인
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'wmenc-ai-web',
  });
});

// Windows Core API 프록시
app.use(
  createProxyMiddleware({
    pathFilter: (pathname) =>
      pathname.startsWith('/api/v1/web/'),

    target: CORE_TARGET,
    changeOrigin: true,
    secure: true,

    proxyTimeout: 300000,
    timeout: 300000,

    selfHandleResponse: false,

    on: {
      proxyRes: (response, req) => {
        if (req.url.startsWith('/api/v1/web/threads/')) {
          response.headers['cache-control'] = 'private, no-store';
          response.headers['referrer-policy'] = 'no-referrer';
        }
      },
      error: (err, req, res) => {
        console.error('Core API proxy error', err.code);

        if (!res.headersSent) {
          res.writeHead(502, {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
          });

          res.end(
            JSON.stringify({
              error: 'core_unavailable',
              message: 'AI 서버에 연결할 수 없습니다.',
            })
          );
        } else {
          res.destroy();
        }
      },
    },
  })
);

// 허용되지 않은 API 요청 차단
app.use('/api', (req, res) => {
  res.status(404).json({
    error: 'not_found',
  });
});

// React 정적 파일 제공
app.use(express.static(distPath));

// React SPA 라우팅 지원
app.use((req, res) => {
  if (
    req.method !== 'GET' &&
    req.method !== 'HEAD'
  ) {
    return res.sendStatus(404);
  }

  res.sendFile(path.join(distPath, 'index.html'));
});

// 서버 실행
app.listen(PORT, '0.0.0.0', () => {
  console.log(`WMENC AI Web running on port ${PORT}`);
  console.log(`Core API target: ${CORE_TARGET}`);
});

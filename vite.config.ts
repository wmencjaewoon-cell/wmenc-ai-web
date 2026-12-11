import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { createLogger, defineConfig, loadEnv } from 'vite'

function devLogger() {
  const logger = createLogger()
  const logError = logger.error
  logger.error = (message, options) => {
    if (message.includes('http proxy error:')) {
      logError('AI Core 웹 프록시 요청에 실패했습니다.', { timestamp: options?.timestamp })
    } else {
      logError(message, options)
    }
  }
  return logger
}

function isPublicSupabaseKey(key: string) {
  if (/^sb_publishable_[\w-]+$/.test(key)) return true
  if (key.split('.').length !== 3) return false
  try {
    const claims = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8'))
    return claims.role === 'anon'
  } catch {
    return false
  }
}

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), [
    'VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY', 'VITE_KAKAO_MAP_JAVASCRIPT_KEY', 'WM_AI_CORE_DEV_TARGET',
  ])
  const supabaseUrl = env.VITE_SUPABASE_URL?.trim() ?? ''
  const supabaseKey = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? ''
  if (supabaseUrl) {
    const url = new URL(supabaseUrl)
    if (url.protocol !== 'https:' || url.href !== `${url.origin}/`) {
      throw new Error('VITE_SUPABASE_URL에 프로젝트의 HTTPS 기본 주소를 입력해 주세요.')
    }
  }
  if (supabaseKey && !isPublicSupabaseKey(supabaseKey)) {
    throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY에 Supabase publishable key 또는 기존 anon 공개 키를 사용해 주세요.')
  }

  const target = new URL(command === 'serve' && env.WM_AI_CORE_DEV_TARGET
    ? env.WM_AI_CORE_DEV_TARGET : 'http://127.0.0.1:8100')
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname)
  if ((target.protocol !== 'https:' && !(target.protocol === 'http:' && loopback)) || target.href !== `${target.origin}/`) {
    throw new Error('WM_AI_CORE_DEV_TARGET에 로컬 루프백 HTTP 또는 승인된 HTTPS 기본 주소를 입력해 주세요.')
  }

  return {
    plugins: [react(), tailwindcss()],
    ...(command === 'serve' ? { customLogger: devLogger() } : {}),
    envPrefix: [],
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(supabaseUrl),
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(supabaseKey),
      'import.meta.env.VITE_KAKAO_MAP_JAVASCRIPT_KEY': JSON.stringify(env.VITE_KAKAO_MAP_JAVASCRIPT_KEY?.trim() ?? ''),
    },
    server: {
      host: '127.0.0.1',
      proxy: {
        '^/api/v1/web/': {
          target: target.origin,
          changeOrigin: !loopback,
          ...(loopback ? { headers: { host: '127.0.0.1' } } : {}),
        },
      },
    },
    preview: { proxy: {} },
  }
})

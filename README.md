# WM AI

우명건축의 AI 업무 공간입니다. React, TypeScript, Vite, Tailwind CSS를 사용합니다. 브라우저는 Windows WM AI Core의 웹 전용 API와 인테리어마켓 Supabase Auth에 연결합니다.

## 로컬 실행

Node.js 20.19 이상인 20.x 또는 22.12 이상이 필요합니다.

```bash
cd ~/Desktop/wmenc-ai-web
npm ci
cp -n .env.example .env.local
npm run dev
```

개발 서버의 기본 주소는 `http://127.0.0.1:5173`입니다. `.env.local`에서 아래 값을 확인하고 환경변수를 수정한 뒤에는 Vite를 재시작합니다.

| 변수 | 용도 |
| --- | --- |
| `VITE_SUPABASE_URL` | 인테리어마켓 Supabase 프로젝트의 HTTPS 기본 주소 |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | 같은 프로젝트의 publishable 공개 키. 기존 anon 공개 JWT 키도 지원합니다. |
| `VITE_KAKAO_MAP_JAVASCRIPT_KEY` | 선택. 업체 지도용 JavaScript 공개 키. 카카오 앱의 웹 플랫폼에 사용하는 웹 출처를 등록합니다. |
| `WM_AI_CORE_DEV_TARGET` | Vite가 서버 측에서 호출할 기본 주소. 기본값은 `http://127.0.0.1:8100`입니다. |

브라우저에서 사용하는 설정은 Supabase 주소, Supabase 공개 키와 선택적인 카카오 지도 JavaScript 공개 키입니다. `AI_BACKEND_SECRET`, `AS_AI_CALLBACK_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `KAKAO_REST_API_KEY`, `KMA_SERVICE_KEY`는 서버 측 환경에서 관리합니다.

Mac에서 Windows Core로 연결하려면 `.env.local`에 아래 값을 설정한 뒤 `npm run dev`를 실행합니다.

```dotenv
WM_AI_CORE_DEV_TARGET=https://ai-web-api.wmenc.co.kr
```

브라우저는 상대 경로 `/api/v1/web/`를 사용하고 Vite가 해당 요청을 Windows Core의 HTTPS 주소로 전달합니다. 로컬 HTTP 원본을 사용할 경우에는 루프백 주소와 `Host: 127.0.0.1`을 사용합니다.

### 로그인과 테스트 기록

이메일과 비밀번호가 설정된 기존 Market 테스트 계정으로 로그인합니다. 웹은 매 요청에서 Supabase 세션의 액세스 토큰을 Bearer 헤더로 전달합니다. 첫 화면의 연결 상태는 `GET /api/v1/web/user/context`의 인증 및 승인 목록 확인 결과입니다. 개발자 패널의 **다시 확인**으로 현재 응답을 확인할 수 있습니다.

최근 대화와 재실행 답변은 Supabase에 계정별로 동기화합니다. 기존 브라우저 기록을 가져오며 서버 연결 실패 중에는 브라우저에 보관한 뒤 재시도합니다. 첨부 파일 원본은 열린 탭에서 유지하며 새로고침이나 기기 전환 후 재분석할 때 다시 첨부합니다. 이전 절차, Windows Core 기억 설정 및 Render 재배포 방법은 [대화 기록 동기화 가이드](docs/conversation-history.md)를 참고하세요.

개발자 패널에서 현재 세션의 모델, 토큰, 분석 유형, 검증 코드와 사용한 검색어를 확인하고 같은 질문의 시도를 비교할 수 있습니다. 일반 채팅 소요 시간은 브라우저가 측정하며 토큰 값은 Core가 제공하는 전문 분석에 표시합니다.

답변의 **테스트 정보**에서 Core가 제공한 도구별 실행 시간, 검색 상태와 실패한 엔진, 오류 코드, 답변 모델 호출 여부와 종료 사유를 확인할 수 있습니다. 답변 본문에는 이해하기 쉬운 오류 안내를 표시합니다.

### 웹 API 사용 범위

| 기능 | 요청 |
| --- | --- |
| 일반 채팅 | `POST /api/v1/web/chat`의 NDJSON `delta`, `done`, `error` 및 최종 JSON |
| 전문 A/S 분석 | `POST /api/v1/web/as/analyze`의 최종 JSON |
| 사진·영상 분석 | `POST /api/v1/web/as/analyze-media`의 multipart `payload`와 반복 `files` |
| 통합 검색 | `GET /api/v1/web/search/web`, `/search/images`, `/search/products`의 `query` |
| 본인 컨텍스트 | `GET /api/v1/web/user/context` |
| 일반 채팅의 주변 업체 | `POST /api/v1/web/chat`의 선택적 `home_id` 또는 `location`과 응답의 `tools.nearby` |
| 전문 A/S 주변 구매처와 수리업체 | `POST /api/v1/web/as/nearby`의 `analysis_id`와 `home_id` |

사진은 최대 5장과 각 10MB, 동영상은 최대 1개와 30MB 및 60초입니다. 파일이 있는 질문은 전문 A/S 분석에서 보냅니다. 전문 분석의 추가 질문은 Core가 발급한 선택지 ID와 함께 처음 설명, 분류, 증상 및 첨부를 재전송합니다. Core가 재시작되어 확인 질문이 만료되면 처음 질문을 다시 실행해 새 선택지를 받습니다.

일반 채팅의 최종 응답에는 뉴스, 관측·예보, 주변 업체, 계산 결과를 함께 표시할 수 있습니다. 날짜와 소수점 단위는 Core 계산 결과를 그대로 사용합니다. 수리 안내에는 적용 조건, 공구와 부품, 검증된 단계, 완료 확인 및 중단 조건을 표시합니다. 사진은 연결 ID로 해당 단계나 항목에 배치하고 같은 사진과 제조사 링크는 한 번 표시합니다.

`completion_status=incomplete`는 부분 응답으로 보관합니다. 반복 중단, 출력 한도, 스트림 오류 및 사용자 취소 각각에 해당하는 상태를 표시합니다. **다시 질문하기**로 재시도하며 다음 모델 요청에는 완료된 답변만 포함합니다.

일반 채팅의 **검색 위치**에서는 등록한 집, 동의한 현재 위치, 대표동네, 직접 지정한 행정구역을 한 번의 요청에 적용할 수 있습니다. 등록한 집을 열면 로그인 계정의 Supabase RLS를 적용해 집 ID, 이름과 기본 집 여부를 조회합니다. 집 주소와 좌표는 Core에서 소유권을 확인한 뒤 사용합니다. 브라우저가 얻은 현재 좌표는 동의한 요청 본문으로만 보내며 대화 기록에 저장하지 않습니다. 지도는 선택적으로 공개 업체 좌표를 표시하며 카카오맵 원문 링크로도 열 수 있습니다. [카카오 지도 Web API](https://apis.map.kakao.com/web/documentation/)

전문 A/S 화면의 주변 업체 조회에는 본인 소유의 완료된 Market 분석과 그 분석에 사용한 집 ID가 필요합니다. 실제 지역 검색의 대상과 권한은 기존 Market Edge 함수가 확인합니다.

## Windows AI Core

`app/web_api.py`의 웹 전용 경로가 포함된 Core 버전을 Windows에 준비합니다. 다음 값은 Windows Core의 서버 측 `.env`에 설정합니다.

```dotenv
SUPABASE_ENABLED=true
SUPABASE_URL=https://<market-project>.supabase.co
SUPABASE_PUBLISHABLE_KEY=<market-public-key>
WM_AI_WEB_TEST_ENABLED=true
WM_AI_WEB_TEST_USER_IDS=<승인된_계정_UUID>,<승인된_계정_UUID>
```

승인 목록에는 인테리어마켓 Supabase Auth의 사용자 UUID를 쉼표로 구분해 입력합니다. 목록이 비어 있으면 모든 계정의 테스트 접근이 거부됩니다. Windows Core의 기존 Ollama·SearXNG 주소와 모델 설정을 사용합니다. 영상 분석에는 실행 계정에서 `ffmpeg`와 `ffprobe`를 실행할 수 있어야 합니다.

```powershell
.\.venv\Scripts\python.exe -m app --port 8100
curl.exe -i http://127.0.0.1:8100/api/v1/web/user/context
```

웹 기능을 활성화한 Core에 인증 없이 요청하면 HTTP 401 `auth_required`가 반환됩니다. HTTP 404 `web_test_disabled`이면 실행 환경의 활성화 설정을 확인합니다. 일반 HTTP 404이면 실행 중인 Core 버전과 요청을 받은 원본을 확인합니다. 인증된 계정이 승인 목록에 없으면 HTTP 403 `web_test_forbidden`이 반환됩니다.

## 운영 HTTPS 배포

```bash
npm run lint
npm run build
```

빌드할 때 위 Supabase 공개 변수를 설정하고 `dist/`를 정적 웹 원본에 배치합니다. 브라우저는 서비스와 동일한 HTTPS 출처에서 `/api/v1/web/` 경로로 API를 요청합니다.

도메인 승인 후 `ai.wmenc.co.kr` 또는 승인된 테스트 호스트에만 아래 경로를 추가합니다. 아래 예시는 Cloudflare Tunnel 커넥터, Core, 그리고 `dist/`를 서빙하는 정적 서버를 같은 Windows 호스트에서 실행하는 구성입니다. 정적 원본의 `8081`은 예시 포트입니다.

```yaml
ingress:
  - hostname: ai.wmenc.co.kr
    path: ^/api/v1/web/
    service: http://127.0.0.1:8100
    originRequest:
      httpHostHeader: "127.0.0.1"
  - hostname: ai.wmenc.co.kr
    service: http://127.0.0.1:8081
  - service: http_status:404
```

기존 로컬 관리형 터널에 병합할 때는 위 호스트의 API와 정적 웹 규칙을 순서대로 기존 와일드카드와 최종 규칙 앞에 삽입합니다. 대시보드 관리형 터널에서는 같은 호스트에 `^/api/v1/web/` 경로를 먼저 둔 **Published application** 경로를 만들고, 원본 HTTP Host Header에 `127.0.0.1`을 지정합니다. 해당 호스트의 나머지 경로는 정적 원본으로 보냅니다. 경로 전체와 Authorization 헤더를 Core까지 전달합니다. [Cloudflare 경로 규칙](https://developers.cloudflare.com/tunnel/features/locally-managed-tunnels/configuration-file/) · [원본 Host 설정](https://developers.cloudflare.com/tunnel/reference/origin-parameters/#httphostheader)

터널 커넥터와 Core가 다른 호스트에 있다면 `127.0.0.1:8100` 원본은 사용할 수 없습니다. Core 호스트에 연결된 승인된 전용 터널이나 Core 앞의 승인된 역방향 프록시에서 같은 경로와 Host 규칙을 적용합니다. 기존 Market의 `/analyze-supabase/start`와 서버 간 인증은 기존 운영 구성에서 관리합니다.

운영 경로를 점검할 때는 `cloudflared tunnel ingress validate`와 `cloudflared tunnel ingress rule https://ai.wmenc.co.kr/api/v1/web/user/context`로 규칙 선택을 확인합니다. 웹 호스트의 Core API 응답은 캐시에서 제외하고 NDJSON을 보내는 경로의 중간 응답 버퍼링을 끕니다. 업로드 프록시에서 사진 5장과 영상 1개의 전체 요청 본문을 수용하는지, 상세 분석이 최종 JSON을 보내기 전에 연결 제한에 걸리는지 검사합니다. [Cloudflare 연결 제한](https://developers.cloudflare.com/fundamentals/reference/connection-limits/)

HTTPS에서 미인증 401을 확인한 뒤 기존 로그인으로 사용자 컨텍스트, 일반 채팅 스트림과 검색을 확인합니다. 일반 채팅의 주변 업체는 **검색 위치**에서 본인 집을 선택한 뒤 조회합니다. 전문 A/S의 주변 업체 조회에는 같은 계정에 이미 존재하는 완료 분석과 해당 집을 사용합니다.

## Core 참고 문서

- [웹 API 명세](../wm-ai-core/docs/web-ai-api.md)
- [채팅 도구 검증 보고서](../wm-ai-core/reports/chat-tools-validation-2026-12-10.md)
- [계산과 반복 생성 검증 보고서](../wm-ai-core/reports/calculation-generation-validation-2026-12-10.md)
# wmenc-ai-web

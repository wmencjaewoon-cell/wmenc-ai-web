# WM AI 대화 기록 동기화

## 기존 구조와 적용 범위

WM AI의 기존 기록은 각 브라우저 출처의 `localStorage`에 `wm-ai-conversations-v1:<사용자 UUID>`로 저장됩니다. `http://127.0.0.1:5173`, `http://localhost:3000`, `https://ai.wmenc.co.kr`은 서로 다른 출처입니다.

인테리어마켓 저장소의 `chat_rooms`, `chat_room_members`, `chat_messages`는 고객·업체 채팅 구조입니다. 최신 로컬 Core의 `docs/supabase-chat-memory.sql`은 모델이 참고할 짧은 일반 채팅을 저장하는 `wm_ai_chat_turns`와 `wm_ai_memory_context` RPC를 정의합니다. 운영 Supabase의 전체 테이블 목록은 관리 인증이 있는 환경에서 아래 SQL로 확인합니다.

웹은 로그인된 인테리어마켓 계정의 Supabase 세션을 사용합니다. Workspace 진입 시 기존 Core 접근 검사가 적용됩니다. 같은 계정의 브라우저와 향후 모바일 클라이언트는 아래 두 테이블을 공유할 수 있습니다.

| 테이블 | 저장되는 데이터 |
| --- | --- |
| `wm_ai_conversations` | 계정 UUID, 대화 UUID, 대화 모드, 제목, 최초 기록 시각 |
| `wm_ai_conversation_entries` | 질문, 답변 시도별 결과와 상태, 해당 답변에서 실행한 주변 검색 갱신 |

대화와 기록의 키는 각각 `(user_id, id)`입니다. 질문 ID는 기존 turn UUID이고 답변 ID는 기존 attempt UUID입니다. 주변 검색 갱신에는 새 UUID가 부여됩니다. 기록은 `conversation_id`와 `turn_id`로, 주변 검색 갱신은 `answer_id`로 연결됩니다. 시각 필드는 UTC 기준 Unix 밀리초입니다. 모바일 클라이언트도 로그인한 사용자 JWT를 사용하고, 대화방을 먼저 추가한 뒤 기존 UUID를 유지하여 기록을 추가합니다. RLS는 `auth.uid()`가 소유자인 행에 한해 조회와 추가를 허용합니다. 동일 UUID의 재시도는 변경 없이 성공할 수 있으며, 기존 항목을 편집하거나 삭제하는 클라이언트 권한은 부여하지 않습니다. [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)

### 가져오기와 재시도

- 업데이트된 웹을 **기존 기록이 보이는 브라우저·프로필·주소**에서 열고 같은 계정으로 로그인합니다. 가져오기는 자동으로 시작됩니다. 여러 주소에 별도 기록이 있으면 각 주소에서 한 번씩 진행합니다.
- 기존 `localStorage` 키는 그대로 유지됩니다. 이후 기록은 계정별 IndexedDB에 먼저 기록됩니다. 동기화 오류가 나타나면 사이드바의 **동기화 다시 시도**를 사용합니다. 온라인 복귀, 탭 활성화, 활성 탭의 정기 확인 시에도 다시 시도합니다.
- 새 기기에서는 같은 Supabase 계정으로 로그인합니다. 질문, 재질문 시도, 검색 결과 카드 및 A/S 보고서가 복원됩니다. 같은 대화방에서는 완료된 이전 답변과 질문을 기존 `messages` 형식으로 Core에 전달합니다.
- 첨부 파일명, 종류, 크기 및 공개 출처가 있는 수리 단계 이미지는 보존됩니다. 사진·동영상 원본은 열린 탭 메모리에 있으며, 새 탭이나 기기에서 재분석할 때는 원본 파일을 재첨부합니다.
- 인증 토큰, 서명된 수리 문맥과 선택지, 검색 위치의 집 ID 및 좌표, 내부 분석 상세를 신규 저장에서 제외합니다. 지도에 표시되는 공개 업체 좌표는 유지합니다. 복원된 확인 질문을 이어가려면 최초 질문을 다시 실행하여 Core에서 확인 질문을 새로 발급받습니다.

## Supabase 적용 순서

1. 인테리어마켓과 웹이 사용하는 Supabase 프로젝트를 확인하고, 관리자 SQL Editor에서 [사전 조회 SQL](../supabase/conversation-history-preflight.sql)을 실행합니다. 결과는 스키마 메타데이터입니다. 같은 용도의 웹 대화 테이블이 있다면 기존 열, 데이터, 정책을 확인하고 웹 저장 계약을 맞춘 뒤 적용합니다.
2. 별도 테스트 프로젝트 또는 운영과 동일한 테스트 스키마에서 [웹 대화 저장 마이그레이션](../supabase/migrations/20261221000000_wm_ai_conversation_history.sql)을 실행합니다. 파일 전체를 한 번에 실행합니다. 이미 점유된 이름에 웹 마이그레이션의 식별 주석이 없으면 트랜잭션이 중단됩니다.
3. 두 테스트 계정으로 대화 동기화 및 접근 분리를 확인합니다. 동일 계정으로 두 브라우저에서 기존 기록 복원과 각 기기에서 추가한 질문의 병합을 확인합니다. 준비가 끝나면 승인된 운영 프로젝트에서 1단계를 확인하고 같은 SQL을 적용합니다.
4. 적용 후 사전 조회 SQL을 다시 실행합니다. 두 웹 테이블에 RLS가 활성화되어 있고 각각 `wm_ai_owner_select`, `wm_ai_owner_insert`가 있는지 확인합니다. 기존 Market과 Core 기억 테이블은 이 파일의 변경 대상에 포함되지 않습니다.

## Windows Core 기억 설정

같은 대화방을 이어가는 데 Windows 코드 변경은 필요하지 않습니다. 웹이 복원한 `conversation_id`와 이전 `messages`를 기존 `/api/v1/web/chat`에 전달합니다.

새 대화방에서도 계정의 관련 일반 대화를 참고하려면 Windows에 그 기능이 포함된 Core가 실행 중이어야 합니다. 운영 DB에서 Core 기억 테이블과 RPC가 이미 존재하는지 확인하고 기존 구조를 사용합니다. 둘 다 없으면 Core 저장소의 `docs/supabase-chat-memory.sql`을 테스트 환경에서 먼저 검증한 뒤 별도로 적용합니다. Windows Core의 `WM_AI_CHAT_MEMORY_ENABLED=true`로 설정해 재시작하고, 서로 다른 대화방에서 주제가 명확히 연결된 일반 질문으로 검증합니다. Core는 질문 유형, 검색 사용, 민감정보 및 토큰 예산에 따라 기억을 제한합니다. 브라우저에서 가져온 과거 기록은 같은 대화방의 문맥으로 즉시 사용 가능하며, Core의 다른 대화방 기억에는 Core가 기억 조건을 만족해 저장한 대화가 사용됩니다.

## Render 재배포

1. 기존 Render 웹서비스의 소스 브랜치에 이번 웹 변경을 반영합니다. 동일한 Supabase 프로젝트를 가리키는 기존 `VITE_SUPABASE_URL` 및 `VITE_SUPABASE_PUBLISHABLE_KEY`가 빌드 시 제공되는지 확인합니다. Windows Core 프록시 대상은 기존 `WM_AI_CORE_TARGET=https://ai-web-api.wmenc.co.kr` 설정을 사용하며, 설정이 없으면 서버의 동일한 기본 URL을 사용합니다. [Render 환경 변수](https://render.com/docs/configure-environment-variables)
2. 기존 웹서비스의 빌드 명령은 `npm ci && npm run build`, 시작 명령은 `npm start`, 상태 확인 경로는 `/health`입니다. 승인된 커밋을 **Manual Deploy → Deploy latest commit**으로 배포하거나 기존 자동 배포 설정을 이용합니다. [Render 배포](https://render.com/docs/deploys)
3. `https://ai.wmenc.co.kr/health`와 기존 로그인 흐름을 확인합니다. 기존 기록이 있는 로컬 주소에서 웹을 실행하고 로그인해 가져오기한 다음 운영 주소와 다른 브라우저에서 같은 계정으로 복원합니다. 각 환경에서 새 질문을 보내 두 기기에 모두 나타나는지 확인합니다. 기존 대화에서 후속 질문과 전문 A/S 보고서 복원을 확인합니다.
4. 웹을 즉시 이전 버전으로 되돌려야 하면 Render에서 이전 배포를 복구합니다. 이미 동기화된 기록은 Supabase에 두고, 다시 새 웹을 배포하면 이어서 읽을 수 있습니다.

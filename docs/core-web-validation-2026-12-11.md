# WM AI 웹 채팅 검증

2026년 12월 11일 KST에 최신 Core API 계약을 기준으로 `wmenc-ai-web`의 응답 표시, 위치 선택, 재질문과 브라우저 이력을 검증했습니다. [Core 웹 API 명세](../../wm-ai-core/docs/web-ai-api.md) · [채팅 도구 검증](../../wm-ai-core/reports/chat-tools-validation-2026-12-10.md) · [계산과 반복 중단 검증](../../wm-ai-core/reports/calculation-generation-validation-2026-12-10.md)

## 실제 연결과 응답

Windows HTTPS의 `GET /api/v1/web/user/context`와 `POST /api/v1/web/chat`이 인증 정보 없이 요청했을 때 HTTP 401 `auth_required`를 반환했습니다. 채팅 경로의 응답은 약 1.24초에 도착했습니다. 이 경로에서 실제 로그인한 계정의 데이터와 배포된 Core 버전은 확인하지 못했습니다.

Mac의 기존 8100 프로세스는 `tools`와 `completion_status` 제공 이전 버전이었습니다. 최신 소스를 루프백 8117에서 별도로 실행하고 실제 Windows Ollama 0.40.21의 `qwen3-vl:8b-instruct` 및 SearXNG로 공개 질문을 처리했습니다. 시간은 각 요청 시작부터 NDJSON의 최종 이벤트까지입니다.

| 질문 | 실제 Core 응답 | 전체 시간 |
| --- | --- | ---: |
| 안녕, 너는 누구야? | 검색을 건너뛰고 일반 채팅 완료. 첫 텍스트 1.25초 | 1.27초 |
| 오늘이 몇년 몇월 몇일이야? | 2026년 12월 11일 금요일, `system_time` | 0.005초 |
| 올해 몇일 남았어? | 연말까지 오늘 제외 20일, 오늘 포함 21일, `calculation` | 0.004초 |
| 오늘 건축 뉴스 알려줘. | 12월 11일자 확인 자료가 없어 12월 10일, 9일, 6일 국토교통부 보도자료 3건을 `latest_available`로 제공. 검색은 `partial` | 10.18초 |
| 부산 날씨 알려줘. | `weather.status=unconfigured`. 검색 요약은 제공했으며 기상청 현재 관측값은 확보하지 못함 | 1.64초 |
| 샤워기 호스 교체 방법을 사진과 함께 알려줘. | `reviewed`. 7단계 중 4·5·6단계에 제조사 사진 3장 연결 | 0.016초 |
| 부산 기장읍 철물점 찾아줘. | `nearby.status=unconfigured`. 실제 업체 결과 없음 | 0.003초 |
| 올해 며칠 남았어? 그리고 오늘 건축 뉴스 알려줘. | 한 응답에서 연말 계산과 최근 기사 3건 반환 | 7.55초 |
| 사진 포함 호스 교체와 부산 기장읍 판매점 검색을 한 번에 요청 | 이 표현에서 Core는 위치 안내와 카카오 미설정 상태를 반환. 수리 단계 결과 없음 | 0.003초 |
| 같은 문장을 12회 출력 요청 | `done_reason=repetition`, `completion_status=incomplete` | 0.95초 |

뉴스의 최신 확인 자료는 원문에 표시된 발행일로 표기했습니다. [국토교통부 12월 10일 보도자료](https://www.korea.kr/briefing/pressReleaseView.do?newsId=156793170)

수리 답변의 단계별 사진 ID와 제조사 출처가 실제 응답에 포함된 것을 확인했습니다. [로얄앤코 샤워기 호스 가이드](https://mall.iroyalbath.com/board/view?id=magazine&seq=1339)

## 브라우저 검증

- Chrome의 모의 Supabase 로그인 및 API로 한글이 청크 경계에서 나뉘는 NDJSON, 최종 JSON, Markdown, 새로고침 후 대화 복원 및 두 계정의 이력 분리를 확인했습니다.
- 이번에 수집한 실제 Core NDJSON을 브라우저에서 재생해 일반 채팅, 날짜와 연말 계산, 최근 기사 3건, 날씨·카카오 미설정, 수리 단계 7개와 사진 3장, 뉴스와 계산이 결합된 응답의 표시를 확인했습니다.
- 모의 결합 응답에서 뉴스 발행일과 행사일, 날씨 0°C와 강수 확률 0%, 공구·부품과 안전 확인, 중복 사진·출처 제거, 공개 업체 거리·전화·카카오맵 링크, 소수 자릿수와 단위를 검증했습니다. 지도 SDK 호출에는 모의 응답을 사용했습니다.
- 본인 집 선택 요청은 집 ID·이름·기본 여부로 제한했습니다. 두 집 중 선택한 ID 전송, 현재 위치 동의, GPS 좌표의 대화 저장 제외, 대표동네와 직접 지정한 지역 구분을 확인했습니다.
- 실제 반복 중단 응답과 모의 출력 한도·오류·사용자 취소를 각각 확인했습니다. 중단 본문을 다음 요청에서 제외했으며 재질문과 정상 코드 및 표 렌더링을 확인했습니다.
- 390px와 320px 너비에서 가로 넘침 없이 채팅을 확인했습니다. 기존 전문 A/S 첨부·추가 질문, 웹·이미지·상품 검색, 기존 A/S 주변 업체 흐름도 별도 브라우저 회귀 테스트를 통과했습니다.
- `npm run lint`와 `npm run build`가 통과했습니다.

## 인증 후 추가 확인

기존 Windows HTTPS Core를 개발 대상으로 사용하려면 `.env.local`의 `WM_AI_CORE_DEV_TARGET`이 `https://ai-web-api.wmenc.co.kr`을 가리키는지 확인하고, 개발 웹에서 기존 인테리어마켓 계정으로 로그인합니다. 이번 검증에서는 해당 HTTPS 경로의 인증 후 응답과 운영 Supabase의 실제 집 목록을 확인할 세션을 사용하지 않았습니다. 최신 Core의 기상청 관측·예보와 실제 카카오 업체 데이터는 각각 서버 측 `KMA_SERVICE_KEY`와 `KAKAO_REST_API_KEY`가 설정된 환경에서 확인할 수 있습니다. 인라인 지도는 공개 웹 JavaScript 키 `VITE_KAKAO_MAP_JAVASCRIPT_KEY`가 설정된 빌드에서 검증할 수 있습니다. [개발 웹 실행 방법](../README.md#로컬-실행)

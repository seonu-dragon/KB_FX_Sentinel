# FX Sentinel — Worker (환율 프록시)

**`GET /rates`** — 무료·무키 환율 API(`open.er-api.com`, 실패 시 `exchangerate.host`)를 프록시해 KRW 페어로 변환합니다.
로컬 `file://` 데모의 CORS 문제를 워커가 대신 해결합니다.

> `POST /advisor`(LLM 브리핑)는 2026-12-29 에 없앴습니다. 데모가 부르지 않는데 인증·한도 없이 공개돼 있어
> 누구나 Workers AI 사용량을 쓸 수 있었습니다. 지금은 `410` 만 돌려줍니다. Workers AI 바인딩은 필요 없습니다.

## 배포

1. https://dash.cloudflare.com → **Workers & Pages** → `fx-sentinel`
2. 코드를 [`fx-advisor.js`](./fx-advisor.js) 내용으로 바꾸고 **Deploy**
3. **Settings → Bindings** 에 Workers AI(`AI`)가 있으면 지웁니다
4. 확인: `GET https://<worker>/` 의 `version` 이 `2.0-no-ai`

## 동작

### 실시간 환율 — `GET https://<worker>/rates`
```json
{ "ok": true, "base": "USD", "source": "open.er-api.com", "asof": "Tue, 14 Jul 2026",
  "spots": { "USD": 1372.5, "EUR": 1495.3, "JPY": 905.4, "CNY": 190.2, "VND": 5.41 } }
```
- `spots` 는 데모 `CUR.spot` 과 동일 의미(원/단위통화, **JPY·VND 는 100단위**).
- 데모는 로드 시 이 값으로 `CUR`·`MARKET.spot` 을 갱신하고 화면을 재계산합니다.
- 워커 미설정·조회 실패 시 데모는 **데모 스냅샷으로 자동 폴백**(사이드바에 `○ 스냅샷` 표시).
- 소스는 무료 API라 **일별 고시** 기준입니다(인트라데이 아님). 캐시 5분.

## 보안(선택)

CORS 허용 출처는 **코드가 아니라 Worker 환경변수**로 제한합니다. `ALLOW_ORIGINS` 에 쉼표로 나열하면,
요청 `Origin` 이 목록에 있을 때만 그 값을 되돌려주고(에코) 나머지는 `Access-Control-Allow-Origin`
헤더 자체를 안 붙여 브라우저가 차단합니다.

```bash
wrangler secret put ALLOW_ORIGINS
# https://<your-site>,https://<user>.github.io
```

미설정 시 기본값은 `*` 입니다. 데모 HTML 을 `file://` 로 열면 `Origin` 이 `null` 이라
allowlist 를 켜면 시세 프록시가 막히기 때문에, **데모 이식성을 위해 기본은 열어두고 운영 배포에서만 잠급니다.**
운영 전환 시에는 위 secret 설정이 필수입니다.

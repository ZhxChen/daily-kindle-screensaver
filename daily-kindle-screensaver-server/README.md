# Kindle 屏保服务器 (Kindle Screensaver Server)

生成包含天气信息、日历（附带农历日期与节气）的 PNG 图像，大小适配 Kindle 电子书的屏幕保护程序。本服务基于 Fastify 开发，使用 Sharp 进行 SVG 到 PNG 的图像转换。

## 特性

- 🌙 **自动深浅色模式**：根据日出日落时间或自定义时间段，自动切换深浅色主题。
- 📅 **农历与节气**：日历部分集成了农历日期与中国传统二十四节气。
- 🌤️ **天气数据对接**：支持对接和风天气 (QWeather) API 获取真实的天气数据。使用 `mock=1` 可离线预览。
- 🐳 **Docker 支持**：提供 Dockerfile 和 Docker Compose 配置文件，支持一键式容器化快速部署。
- 🔤 **中文字体适配**：容器内已预装 `fontconfig` 及 Noto Sans CJK 与 Noto Serif CJK 中文字体，确保渲染出的中文字符（星期、农历、节气、更新时间等）显示正常。


## 选择版面并保存档位

打开 `/`，选择机型与地区，在「基础与模板」切换版面。预览默认使用模拟天气和模拟新闻，倒数日取当前草稿。勾选「实时数据」会请求真实天气、已启用的新闻源及可选 AI 服务。「超长新闻测试」强制使用模拟数据。点击「保存并刷新缓存」，再复制档位链接到 Kindle 的 `IMAGE_URI`。以后修改该档位无需再改 Kindle。

| 内容 | 横屏 | 竖屏 |
|---|---|---|
| 天气日历 | `classic` 经典、`tearoff` 单向历、`swiss` 大字报、`dashboard` 仪表盘、`inkserif` 宋韵 | `portrait` |
| 每日新闻（Beta） | `weather-news` | `weather-news-portrait` |
| 倒数日 · Bento 矩阵 | `weather-countdown-bento` | `weather-countdown-bento-portrait` |
| 倒数日 · 焦点看板 | `weather-countdown-focus` | `weather-countdown-focus-portrait` |
| 倒数日 · 双栏卡片 | `weather-countdown` | `weather-countdown-portrait` |

请求指定模板时，服务端按方向排列长短边并等比缩放。横屏 PNG 默认旋转 270°，竖屏和预览无需旋转。旧链接不带 `template` 时沿用经典版面和原尺寸规则。无状态链接 `/screensaver.png` 和 `/preview.svg` 仅支持上表「天气日历」中的 6 套纯天气模板。指定新闻或倒数日模板会返回 HTTP 400，请保存配置并使用档位链接。

### 档位与数据目录

首次启动在 `DATA_DIR`（默认 `./data`）创建 `profiles.json`，含 `landscape`、`portrait`。两份 Compose 都挂载 `./data:/app/data`，相对路径以各自的 Compose 文件为准。请确保服务进程能写入目录。同一目录仅供单个实例使用。配置在同目录写临时文件后原子替换，损坏内容会备份为 `profiles.json.bak-*` 后恢复默认值。保存时递增版本并清除该档位图片缓存，跨本地午夜不复用旧图。

| 请求 | 说明 |
|---|---|
| `GET /api/profiles` | 返回 `profiles`、模板方向表 `templates`、无状态模板列表 `statelessTemplates` 及 `aiConfigured`、`adminAuthEnabled` |
| `PUT /api/profiles/:profile` | 提交完整档位 JSON，创建或替换，版本由服务端生成 |
| `DELETE /api/profiles/:profile` | 删除档位，默认档位至少保留一个 |
| `GET /p/:profile/screensaver.png` | Kindle 图片，支持 `mock=1` 与 `norotate=1` |
| `GET /p/:profile/preview.svg` | 正向 SVG，支持 `mock=1` |
| `POST /api/preview.png`、`POST /api/preview.svg` | 请求体为草稿档位，默认实时，`?mock=1&long=1` 测试超长新闻。不保存草稿 |
| `POST /api/rss/test` | 提交 `{"url":"https://example.org/feed"}`，返回耗时和最多三条标题与摘要，失败时返回错误 |

例如把以下 JSON 提交到 `PUT /api/profiles/desk`，再打开 `/p/desk/preview.svg?mock=1`。档位名用英文字母或数字开头，可含下划线与短横线，最长 48 字符。

```json
{
  "orientation": "portrait",
  "template": "weather-countdown-portrait",
  "width": 1680, "height": 1264,
  "locationId": "101210910", "displayTag": "3", "night": "auto",
  "countdowns": [
    {"title": "元旦", "targetDate": "2027-01-01", "repeat": "yearly", "pinned": true}
  ],
  "news": {
    "feeds": [{"tag": "阅读", "url": "https://example.org/feed", "enabled": false}],
    "limit": 5, "summaryLines": 4, "cacheTtlMinutes": 120, "aiSummary": false
  }
}
```

- 倒数日最多十条，支持可选备注 `note`。以进程 `TZ` 的自然日为准，优先置顶，再按相距天数绝对值取前三。`none` 过期隐藏，`yearly` 自动滚动并在平年将 2 月 29 日调整为 28 日，`countup` 过期显示已过天数。
- 最多三个 RSS 2.0 或 Atom 1.0 源。每源限时 7 秒、2 MiB、三次重定向。按源交错去重，显示 3–5 条，每条 0–6 行摘要（默认 4 行，0 为仅标题）。每日新闻（Beta）按实际条数排列通栏头条和双栏新闻，摘要行数受标题长度与剩余高度限制。缓存 60–240 分钟，抓取失败可使用内存中的上次结果，重启后清空。无可用结果时显示占位文案。
- 默认仅适合可信局域网。配置 `ADMIN_TOKEN` 后，用 `Authorization: Bearer <token>` 访问写接口、RSS 测试及可请求外部地址的实时草稿预览。读取档位、图片和模拟预览仍然公开。避免在新闻源地址中嵌入密钥或私人订阅令牌。`RSS_BLOCK_PRIVATE_IP` 默认 `false`，允许局域网 RSSHub，设为 `true` 会检查每次连接及重定向的目标地址。
- 在服务端设置 `OPENAI_API_KEY` 后，只有启用 `news.aiSummary` 且显示摘要的新闻版面才会将文章标题与原摘要发送至兼容服务。默认 `OPENAI_BASE_URL=https://api.openai.com/v1`、`OPENAI_MODEL=gpt-4o-mini`、`OPENAI_TIMEOUT_MS=8000`。失败回退原摘要。按文章链接、GUID 或标题的哈希在 `ai-summary-cache.json` 保留最多 500 条摘要。

## 接口说明 (Endpoints)

| 接口地址 | 说明 |
|---|---|
| `GET /` | 配置面板 UI（单页应用，可在浏览器中选择城市与参数） |
| `GET /health` | 健康检查（返回服务器时间戳） |
| `GET /preview.svg` | 调试 SVG 预览（可在普通浏览器中直接打开进行布局排版调试） |
| `GET /screensaver.png` | **核心接口** — 返回直接适配 Kindle 锁屏的 PNG 图像 |
| `GET /cities.json` | 城市列表 JSON 数据（供配置面板使用） |

### 接口查询参数 (Query Parameters)

以下参数为可选参数，未提供时将默认使用 `.env`（本地开发）或 `docker-compose.build.yml`（Docker 部署）中配置的全局默认值。

| 参数名 | 示例值 | 说明 |
|---|---|---|
| `template` | `swiss` | 仅支持 6 套纯天气模板，默认 `classic`；传入新闻或倒数日模板返回 HTTP 400 |
| `width` | `1680` | 输出图像宽度 (范围: 400–2500) |
| `height` | `1264` | 输出图像高度 (范围: 400–2500) |
| `night` | `on` / `off` / `auto` / `22-06` | 深色/夜间模式控制。`auto` 会根据 API 获取的日出日落时间自动计算；`22-06` 为自定义 22 点到次日 6 点为夜间。 |
| `locationId` | `101210910` | 和风天气 Location_ID，支持 3 至 12 位字母或数字。服务端据此请求天气，并用 `cities.json` 反查页眉地名。推荐唯一指定城市的方式；未传时使用环境变量默认 `QWEATHER_LOCATION_ID` |
| `locationName` | `金东` | （可选）仅重写页眉显示的区县名，**不**用于查询天气 |
| `locationAdm2` | `金华` | （可选）仅重写页眉显示的地级市名 |
| `locationAdm1` | `浙江` | （可选）仅重写页眉显示的省级名（页眉当前未直接展示，保留兼容） |
| `displayTag` | `0`–`F` | 十六进制位掩码。bit0(`0x1`) 同时显示地级市；bit1(`0x2`) 保留 区/县/市 称谓；bit2–3(`0x4`/`0x8`) 底部 5 个整点预报的间隔，编码为 `间隔-1`（`0`=1h、`1`=2h、`2`=3h、`3`=4h）。默认 `3`（地区项全开 + 1h 间隔）。例如 `F` = 两显示位全开 + 4h 间隔 |
| `mock` | `1` / `0` | 启用 Mock 模式，使用内置模拟天气数据，不调用和风天气 API。适用于调试和预览 |
| `norotate` | `1` / `0` | 跳过 PNG 输出的 270° 旋转。默认旋转以适配 Kindle 横屏显示；设为 `1` 可在浏览器中查看正常方向的图像 |

---

## 环境变量配置说明

主要配置项（可在本地 `.env` 或 `docker-compose.build.yml` 中配置）：

- `DATA_DIR`：档位配置和 AI 摘要缓存目录，默认 `./data`，Compose 中为 `/app/data`
- `ADMIN_TOKEN`：可选管理令牌，设置后写接口、RSS 测试及可访问外部地址的实时草稿预览需要 Bearer 认证
- `RSS_BLOCK_PRIVATE_IP`：默认 `false`，设为 `true` 时阻止 RSS 请求及重定向访问私网地址
- `OPENAI_API_KEY`：可选的 AI 摘要服务密钥，未设置时使用新闻源原摘要
- `OPENAI_BASE_URL`：兼容 OpenAI 的 API 基础地址，默认 `https://api.openai.com/v1`
- `OPENAI_MODEL`：摘要模型，默认 `gpt-4o-mini`
- `OPENAI_TIMEOUT_MS`：摘要请求超时时间，默认 `8000` 毫秒
- `PORT`：服务端监听端口，默认 `3000`
- `HOST`：服务端绑定主机地址，默认 `0.0.0.0`
- `TZ`：服务端时区，影响日历日期、「更新」时间与 `auto` 夜间模式。Docker 建议设为目标地区时区（例如 `Asia/Shanghai`）；本地未设置时使用操作系统时区
- `QWEATHER_API_KEY`：和风天气 API Key。获取真实天气数据时必需。未配置时仅显式指定 `mock=1` 才能预览，正式图片接口返回 503
- `QWEATHER_API_HOST`：和风天气 API Host 域名（例如个人版/商业版专用域名）
- `QWEATHER_LOCATION_ID`：默认和风 Location_ID（如 `101210910`）；URL 未带 `locationId` 时使用此值请求天气
- `QWEATHER_LOCATION_NAME` / `QWEATHER_LOCATION_ADM2` / `QWEATHER_LOCATION_ADM1`：默认页眉地区名（当 URL 未带 `locationId` 且无法从 `cities.json` 反查时使用）
- `QWEATHER_RANGE`：搜索范围，默认 `cn`（预留）
- `QWEATHER_LANG`：返回数据语言，默认 `zh-hans`
- `QWEATHER_UNITS`：度量单位，默认 `m`（摄氏度），可设为 `i`（华氏度）。模拟预览使用摄氏度
- `KINDLE_WIDTH` / `KINDLE_HEIGHT`：默认输出图片尺寸（范围 400–2500）
- `KINDLE_NIGHT_MODE`：默认的夜间模式设置，可选 `auto`（按日出日落完整时间）、`on`、`off` 或类似 `22-06` 的时段
- `CACHE_TTL_SECONDS`：天气数据与 PNG 的内存缓存有效期，默认 `60` 秒。同一城市的并发请求共用上游数据
- `PNG_STALE_SECONDS` 控制正常缓存过期后旧图的额外保留时间，默认 3600 秒，设为 0 可关闭。天气服务失败时，若同参数旧图仍在缓存中，则返回该图并附带 `X-Weather-Status: stale`，否则返回 503。渲染失败返回 500，客户端保留原图
- `CACHE_MAX_ENTRIES`：天气数据缓存和 PNG 缓存各自允许的最大条目数，默认 `128`，最小值为 `8`
- `TRUST_PROXY`：是否信任反向代理传入的 `X-Forwarded-*` 请求头，默认 `true`；直连部署可设为 `false`

> **部署提示（个人自托管）**：服务面向内网/本机使用即可。请勿将端口无鉴权地直接暴露到公网；如需外网访问，请使用 VPN 或反向代理访问控制。

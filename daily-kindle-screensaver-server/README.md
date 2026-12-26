# Kindle 屏保服务器 (Kindle Screensaver Server)

生成包含天气信息、日历（附带农历日期与节气）的 PNG 图像，大小适配 Kindle 电子书的屏幕保护程序。本服务基于 Fastify 开发，使用 Sharp 进行 SVG 到 PNG 的图像转换。

## 特性

- 🌙 **自动深浅色模式**：根据日出日落时间或自定义时间段，自动切换深浅色主题。
- 📅 **农历与节气**：日历部分集成了农历日期与中国传统二十四节气。
- 🌤️ **天气数据对接**：支持对接和风天气 (QWeather) API 获取真实的天气数据。使用 `mock=1` 可离线预览。
- 🐳 **Docker 支持**：提供 Dockerfile 和 Docker Compose 配置文件，支持一键式容器化快速部署。
- 🔤 **中文字体适配**：容器内已预装 `fontconfig` 及 Noto Sans CJK 中文字体，确保渲染出的中文字符（星期、农历、节气、更新时间等）显示正常。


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

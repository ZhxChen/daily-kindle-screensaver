# Kindle 动态天气日历屏保

这是一个为越狱（Jailbroken）Kindle 设备设计的锁屏壁纸自动更新系统。系统会自动定时唤醒 Kindle，从自定义的后端服务器拉取最新的 PNG 壁纸（包含今日天气、未来天气预报、农历日期、中国传统二十四节气等信息），并无缝替换 Kindle 系统内置的锁屏图片。

![配置面板预览](docs/config-panel-preview.png)

---

## 📂 项目结构

整个项目包含以下两个主要子模块：

1. **[daily-kindle-screensaver-server](daily-kindle-screensaver-server)**：运行在服务器端上的 Node.js 后端服务，负责获取天气数据并渲染出适合 Kindle 分辨率的 PNG 图像。它提供了一个可视化的网页配置面板，允许在浏览器中调整设置。
2. **[daily-kindle-screensaver-client](daily-kindle-screensaver-client)**：运行在已越狱 Kindle 设备上的 KUAL 插件客户端，包含唤醒调度程序、安全下载和文件校验逻辑。

```text
.
├── daily-kindle-screensaver-server/ # 服务端模块 (TypeScript + Fastify + Sharp)
│   ├── src/                         # 源码
│   ├── public/                      # 静态资源与配置面板 UI
│   ├── Dockerfile                   # Docker 镜像构建配置
│   └── docker-compose.build.yml     # 本地 Docker 镜像构建与启动编排文件
├── daily-kindle-screensaver-client/ # 客户端模块 (Shell + Upstart + KUAL config)
│   ├── bin/                         # 核心执行脚本（下载、调度、校验）
│   ├── config.xml                   # KUAL 插件配置文件
│   └── menu.json                    # KUAL 面板菜单定义
└── LICENSE                          # 开源许可证 (MIT)
```

---

## 🚀 快速开始

### 第一步：部署服务端 (daily-kindle-screensaver-server)

服务端可以使用 Docker 部署（推荐），也可以直接在本地 Node.js 环境中运行。

#### 使用 Docker Compose 快速部署（推荐）

直接拉取 GitHub Container Registry 上预构建的多架构镜像（支持 amd64 / arm64），无需克隆仓库或本地编译。

**第一步**：在任意位置创建一个目录并进入：
```bash
mkdir kindle-screensaver-server && cd kindle-screensaver-server
```

**第二步**：创建 `docker-compose.yml` 文件，将 `YOUR_QWEATHER_API_KEY` 和 `YOUR_QWEATHER_API_HOST` 替换为您的和风天气 API Key 和个人 API Host 域名：

```yaml
services:
  screensaver-server:
    image: ghcr.io/zhxchen/daily-kindle-screensaver-server:latest
    container_name: kindle-screensaver-server
    ports:
      - "3000:3000"
    environment:
      - PORT=3000
      - HOST=0.0.0.0
      - QWEATHER_API_KEY=YOUR_QWEATHER_API_KEY
      - QWEATHER_API_HOST=YOUR_QWEATHER_API_HOST
      - TZ=Asia/Shanghai
    restart: unless-stopped
```

> **注意**：`QWEATHER_API_KEY` 与 `QWEATHER_API_HOST` 皆为必填。`TZ` 控制服务端的日历、时间显示和自动夜间模式，建议设为目标地区时区（例如 `Asia/Shanghai`）。

**第三步**：启动服务：
```bash
docker compose up -d
```
服务启动后将监听 `3000` 端口。


服务运行后，在浏览器中访问 `http://<your-server-ip>:3000/` 即可打开**配置面板 UI**。在面板中，您可以搜索并选择您的城市，预览生成的锁屏图像。


---

### 第二步：配置并安装客户端 (daily-kindle-screensaver-client)

1. 从 [GitHub Releases](https://github.com/ZhxChen/daily-kindle-screensaver/releases) 下载最新版本的 `daily-kindle-screensaver-client-*.zip`，解压后将整个 `daily-kindle-screensaver-client` 目录拷贝到 Kindle 的 `extensions/` 目录下：
   ```text
   /mnt/us/extensions/daily-kindle-screensaver-client/
   ```
2. 在浏览器中打开服务端的配置面板（`http://<your-server-ip>:3000/`），在面板中配置好城市、宽度、高度等参数并生成满意的预览图后，**点击面板上的“复制链接”按钮**，即可获得一键生成的专属壁纸 URL。
3. 编辑 Kindle 上的 `bin/config.sh`（请确保使用支持 Unix 换行符的编辑器，如 VS Code、Vim 等）：
   - `IMAGE_URI`：直接粘贴刚才从网页端复制的一键生成 URL。
   - `UPDATE_TIMES`：设置每天的固定更新时间，例如 `06:00 08:00 10:00 14:00 18:00 22:00`。
   - `SCHEDULE_TZ`：设置 `UPDATE_TIMES` 使用的时区。该值使用 POSIX TZ 格式，例如 `CST-8` 表示 UTC+8；留空则使用 Kindle 当前设备时间。
   - `DEFAULTINTERVAL`：当 `UPDATE_TIMES` 为空或没有有效时间时使用的备用更新间隔，单位为分钟。
4. 打开 Kindle 上的 **KUAL** 面板，进入 `Daily-Kindle-Screensaver`：
   - 点击 **Enable screensaver redirect**：启用锁屏图片路径的软链接替换（安全备份原系统锁屏目录，并重定向至本项目目录）。
   - 点击 **Enable auto-download**：启动系统的定时自动更新后台守护进程。


---

## 💰 关于和风天气 API 用量与费用说明

和风天气（QWeather）的套餐、接口分组、免费额度和计费规则可能调整，请以和风天气控制台中当前订阅计划及官方价格说明为准。本项目不保证固定的免费请求额度。

### 为什么本项目的使用通常是免费的？
* **充足的月度免费额度**：和风天气将不同的数据 API 划分为独立的计费组。本项目所调用的天气预警、天气预报、实时天气、GeoAPI 等均属于 **“天气和基础服务”** 分组，该分组**每月提供 50,000 次的免费请求额度**（每自然月初自动重置）。
* **日常更新用量估算**：
  * 若您的 Kindle 设置为每 2 小时更新一次，一个月仅需请求约 \(12 \times 30 = 360\) 次。
  * 即使按极高频率每 15 分钟更新一次计算，一个月也仅请求 \(96 \times 30 = 2,880\) 次。
  * 上述用量远远低于每月 50,000 次的免费限额，因此在正常使用下不会产生任何费用。

服务端会缓存天气数据，缓存有效期由 `CACHE_TTL_SECONDS` 控制；同一地点在缓存期内重复生成图片不会重复请求天气数据。配置面板预览使用 `mock=1`，不会调用和风天气 API。部署前建议根据实际更新频率，在和风天气控制台查看用量并设置费用告警。

---

## 📄 LICENSE

本项目基于 [MIT 许可证](LICENSE) 开源。

# ClipKeeper

本地运行的视频提取 Web 应用。把视频分享文案或链接贴进去，应用会在自己的电脑上提取视频、保存到本地，并在可用时生成视频文稿。

## 主要功能

- 支持粘贴完整链接、短链、平台分享文案。
- 抖音链路会自动尝试多层提取：`yt-dlp` 直提、页面解析、桌面浏览器抓流、移动端浏览器抓流。
- 抖音会优先产出无水印视频流；如果平台只返回已压入画面的水印版本，应用不会用裁剪或涂抹破坏画面。
- 提取过程中显示进度：解析链接、尝试直提、浏览器兜底、下载视频、生成文稿。
- 可选 Whisper 本地语音识别，提取完成后输出视频文稿。
- 文件默认保存到本机 `tmp/demo-extracts`。

## 支持平台

当前已接入：

- YouTube
- X / Twitter
- 抖音
- 快手
- Reddit
- Instagram
- 小红书

稳定性会受平台风控、验证码、登录态、地区、网络环境、链接是否失效影响。公开视频成功率最高；私密、删除、仅粉丝可见、验证码拦截内容通常无法提取。

## 环境要求

推荐环境：

- macOS
- Node.js 20 或更新版本
- `yt-dlp`
- `ffmpeg`
- Chrome、Chromium、Arc、Brave 或 Edge 之一，用于浏览器兜底

macOS 可以用 Homebrew 安装基础依赖：

```bash
brew install node yt-dlp ffmpeg
```

## 安装

克隆项目：

```bash
git clone https://github.com/aaba9152/clipkeeper.git
cd clipkeeper
```

安装依赖：

```bash
npm install
```

检查本机环境：

```bash
npm run doctor
```

如果看到 `MISSING`，按终端提示补齐对应软件。

## 启动网页

```bash
npm run local
```

打开终端显示的地址，通常是：

```text
http://localhost:3000
```

使用方式：

1. 把视频链接或分享文案贴进输入框。
2. 勾选权限确认。
3. 点击提取。
4. 等待进度完成。
5. 下载视频；如果已安装 Whisper，还会显示视频文稿。

## 字幕和文稿

视频文稿依赖本机 Whisper。需要时运行：

```bash
npm run setup:whisper
```

这会在项目目录下创建 `.local/whisper-venv`，安装 `openai-whisper` 并预下载默认 `base` 模型。首次安装会比较慢，后续会复用本地环境。

如果不安装 Whisper，视频提取仍可使用，只是不会生成文稿。

## 命令行提取

不打开网页也可以直接提取：

```bash
npm run extract -- "https://v.douyin.com/example/" --output-dir tmp/extract-output
```

成功后终端会输出文件路径、文件大小和提取方式。

## 本地文件位置

网页模式默认保存到：

```text
tmp/demo-extracts
```

命令行模式保存到你传入的 `--output-dir`。

这些目录不会提交到 GitHub。

## Cookie 和浏览器状态

应用会自动尝试公开直提。遇到平台风控时，会尝试读取本机浏览器状态或启动隐藏浏览器兜底。

你通常不需要手动导出 cookie。遇到失败时，可以先用本机浏览器打开一次原视频，确认能播放，然后回到应用重试。

可选配置：

```bash
cp .env.example .env.local
```

普通本地用户不需要填写数据库、对象存储或 Vercel 配置。`npm run local` 会强制使用本机直提模式。

## 常用命令

```bash
npm run local          # 启动本地网页
npm run doctor         # 检查本机依赖
npm run setup:whisper  # 安装字幕依赖
npm run extract -- URL # 命令行提取
npm test               # 运行测试
npm run build          # 构建检查
```

## 限制说明

- 不保证所有平台、所有链接都能成功。
- 链接失效、内容删除、私密可见、验证码、人机验证、地区限制会导致失败。
- 抖音无水印依赖平台返回可用的无水印播放流。
- 下载和保存只应在你拥有合法权限时使用。

## 开发说明

核心目录：

- `app/`：Next.js 页面和 API
- `components/`：前端组件
- `lib/`：应用服务、平台识别、运行模式、字幕逻辑
- `worker/src/`：视频提取、平台策略、抖音解析链路
- `tests/`：单元测试和策略测试

提交前建议运行：

```bash
npm test
npm run build
```

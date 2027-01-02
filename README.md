# 饮品号码本

手表端快应用 + 手机端 AstroBox 插件，用来记录「瑞幸 / 喜茶」的数字杯号图鉴，以及「星巴克」啡快取餐口令。

- 手表端：Vela 快应用 `com.drink.numberbook`，适配 REDMI Watch 5 eSIM / Watch 6（432×514）
  与小米手环 9 Pro / 10 Pro（336×480）
- 手机端：AstroBox V5 插件「饮品号码本助手」，通过 Interconnect 与手表互联

## 功能

**手表端**
- 多品牌：瑞幸（3 位 000–999）、喜茶（4 位 0000–9999）数字杯号图鉴；星巴克为「口令」型品牌（phrase）
- 号码图鉴样式 A/B/C；特殊号配色：豹子号蓝紫、爱情号（520/521）红、已收集青绿
- 星巴克口令册：啡快不给数字号只给一句随机口令（如「今日锦鲤」），按日期倒序收集展示
- 深色 / 象牙白双主题；「我的」统计（总数、本月、品牌统计）
- 记录页按日期分组、滚动加载、长按确认删除；号码/口令详情页可再加一杯、删除
- 手机端增删改记录后，当前页面自动刷新（事件通知 + 内存版本号轮询）
- 「连接同步」页：给手机插件连接、显示消息 / 回包计数、外部菜单各品牌版本
- 「关于」页：作者、开源仓库、菜单数据仓库

**手机端插件**
- 号码本首页：10×10 号码格、翻页、喜茶按千位分组、特殊号配色；星巴克为口令册样式
- 点顶部品牌弹出品牌列表（各品牌入册数 / 口令数）
- 点号码改饮品名 / 再加一杯 / 删除该号码
- 与手表一致的「添加记录」页（数字键盘）；星巴克「添加口令」页（输入口令 + 选饮品 + 日期）
- 两个独立背景按钮：手表背景 / 插件背景（各自保存）
- 菜单更新：对比 GitHub 仓库版本，仅版本更高时拉取并推送给手表（多镜像，国内流量可用）
- 导出 / 导入记录：调用系统文件管理器（.json）
- 重新拉起手表快应用
- 「关于」：作者 @llllfish、开源仓库、菜单数据仓库

## 目录结构

```
app/                手表端快应用（Vela）
  src/              app.ux、manifest.json、common/、各页面 index.ux（book/records/me/add/detail/settings/brands/connect/about）
  package.json
plugin/             手机端 AstroBox 插件（V5）
  manifest.json     storage_dirs / permissions
  backend/main.mjs  后端：设备、Interconnect、HTTP 服务、/data 存储、菜单缓存
  web/              插件页面（index.html + main.js）
release/            已构建产物（rpk / abp 各版本）
docs/               产品介绍、更新说明
```

## 安装使用

1. 手表安装 `release/vc21_plugin1.04.0/com.drink.numberbook.1.0.0-vc21.rpk`
2. AstroBox 导入 `release/vc21_plugin1.04.0/饮品号码本助手_v1.04.0.abp`
3. 打开插件 → 我的 → 打开手表应用并连接 → 手表跳「连接同步」页 → 已连接

## 开发

**手表端**（需要 Node 与 `aiot-toolkit`）

```bash
cd app
npm install
npx aiot build          # 产物在 app/dist
```

**手机端插件**（需要 `astrobox-pack`）

```bash
cd plugin
npx astrobox-pack pack . --web web/index.html --out dist/drink-helper.abp
```

插件后端为 QuickJS（AstroBox V5 脚本），注意：
- 无 `TextEncoder` / `fetch`，HTTP 由插件自带 `host.httpServer` + 内置浏览器页面完成
- 写文件用 `qjs:std`，目录 `/data`（manifest 中 `"storage_dirs": true`）
- Interconnect 消息载荷必须是对象（不要传 JSON 字符串，否则二次序列化）

## 菜单数据仓库

品牌菜单（饮品列表、版本号、品牌模式）放在独立仓库：
[llllfish/drink-numberbook-data](https://github.com/llllfish/drink-numberbook-data)
（`index.json` + `menus/lk.json`、`menus/hx.json`、`menus/sb.json`；改菜单后把 `version` +1，
并 purge jsDelivr 缓存：`https://purge.jsdelivr.net/gh/llllfish/drink-numberbook-data@main/index.json`）

## 版本

- 手表端：`vc21`（versionName 1.0.0）
- 手机插件：`1.04.0`

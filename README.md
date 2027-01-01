# 饮品号码本

手表端快应用 + 手机端 AstroBox 插件，用来记录「瑞幸 / 喜茶」等饮品的杯号（取餐号）。

- 手表端：Vela 快应用 `com.drink.numberbook`，适配 Redmi Watch 5 eSIM / REDMI Watch 6（432×514）
  与小米手环 9 Pro / 10 Pro（336×480）
- 手机端：AstroBox V5 插件「饮品号码本助手」，通过 Interconnect 与手表互联

## 功能

**手表端**
- 记录「日期 + 品牌 + 饮品 + 杯号」，本地保存，历史记录
- 号码图鉴：瑞幸 3 位 000–999、喜茶 4 位 0000–9999；样式 A/B/C 可选
- 特殊号配色：豹子号（000…999）蓝紫、爱情号（520/521）红、已收集青绿
- 深色 / 象牙白双主题；「我的」统计（总数、本月、品牌统计）
- 记录页按日期分组、滚动加载、长按确认删除；号码详情页可再加一杯/删除
- 「连接同步」页：给手机插件连接、显示收到的消息与回包计数

**手机端插件**
- 号码本首页：10×10 号码格、翻页、喜茶按千位分组、特殊号配色
- 点号码改饮品名 / 再加一杯 / 删除该号码
- 与手表一致的「添加记录」页（品牌 → 分类 → 饮品 → 数字键盘 → 日期）
- 两个独立背景按钮：手表背景 / 插件背景（各自保存）
- 菜单更新：对比 GitHub 仓库版本，仅版本更高时拉取并推送给手表（多镜像，国内流量可用）
- 导出 / 导入记录：调用系统文件管理器（.json）
- 重新拉起手表快应用

## 目录结构

```
app/                手表端快应用（Vela）
  src/              app.ux、manifest.json、common/、各页面 index.ux
  package.json
plugin/             手机端 AstroBox 插件（V5）
  manifest.json     storage_dirs / permissions
  backend/main.mjs  后端：设备、Interconnect、HTTP 服务、/data 存储
  web/              插件页面（index.html + main.js）
release/            已构建产物（rpk / abp）
docs/               更新说明、产品介绍
```

## 安装使用

1. 手表安装 `release/vc16_plugin1.01.0/com.drink.numberbook.1.0.0-vc16.rpk`
2. AstroBox 导入 `release/vc16_plugin1.01.0/饮品号码本助手_v1.01.0.abp`
3. 打开插件 → 我的 → 打开手表应用并连接 → 手表跳「连接同步」页 → 已连接

详细更新内容见 `docs/更新说明_vc9到vc16.md`。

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

品牌菜单（饮品列表、版本号）放在独立仓库：
[llllfish/drink-numberbook-data](https://github.com/llllfish/drink-numberbook-data)
（`index.json` + `menus/lk.json`、`menus/hx.json`；改菜单后把 `version` +1）

## 版本

- 手表端：`vc16`（versionName 1.0.0）
- 手机插件：`1.01.0`

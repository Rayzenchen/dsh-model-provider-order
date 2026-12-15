# 模型提供商拖动排序（@local/dsh-model-provider-order）

[English](README.en.md) | 中文

在 DeepSeek Harness 的**设置 → 模型**页里，按住写着提供商名字的那一行上下拖动，就能
调整提供商的顺序，把常用的排到最上面 —— 不用再去改配置文件。

而且**同一个顺序会同步到聊天框**：会话输入框里的模型菜单和 `/model` 弹窗都读同一份模型目录，
插件把目录里的提供商分组按你的顺序排好，于是设置页、模型菜单、`/model` 三处看到的排列完全一致。

「DeepSeek 账号」和「DeepSeek 官方」这两行是 DSH 自己写死在头两位的（模型菜单里也固定如此），
插件改不动它们 —— 所以设置页对这两行也**不提供拖动**，让两边保持同一套规则。

<p><img src="icon.svg" width="72" height="72" alt="拖动排序图标：三行列表，其中一行被上移箭头带起"></p>

## 安装

**要求**：DeepSeek Harness `0.3.0-rc.2` 或更新（清单里的 `engines.dsh` 声明为 `^0.3.0-rc.2`，
更老的版本会在安装时被拒绝）。纯 JavaScript，没有构建步骤。

从 GitHub 安装（`v1.0.1` 是标签，也可以省略跟 `main`）：

```sh
dsh plugin --profile <profile> add github:Rayzenchen/dsh-model-provider-order#v1.0.1
```

从本地目录安装：

```sh
dsh plugin --profile <profile> add /path/to/dsh-model-provider-order
```

在 Desktop 应用里，也可以让 agent 用 `plugin_manager` 的 `install_bundle` 装同一个 spec。
装完**刷新页面**即可（功能全在浏览器侧）；卸载用
`dsh plugin --profile <profile> remove @local/dsh-model-provider-order`。

## 用法

只有一条规则：**在「设置 → 模型」里按住提供商名字那一行拖动**。

1. 打开**设置 → 模型**。
2. 按住卡片标题行（写着提供商名字的那一行，别按到「编辑 / 删除」按钮上）上下拖动。
   鼠标越过另一张卡片的中线时，两张卡片之间会出现一条**蓝线**标出落点，松手即落下；
   拖到列表上下边缘时列表会自动滚动；拖动中按 `Esc` 取消，不保存。
3. 也可以先聚焦卡片左下角的拖动钮（悬停卡片时更清晰），用 `↑` / `↓` 一格一格移动。
4. 页面底部的「**恢复默认顺序**」清掉自定义顺序，回到 DSH 自带的排列。

保存成功、失败、恢复成功都会在页面底部给出**可见提示**（同时有读屏播报）。

## 生效范围

| 位置 | 行为 |
|---|---|
| 设置 → 模型 | 提供商卡片按你的顺序排列；「DeepSeek 账号 / DeepSeek 官方」固定最上两行，不可拖动 |
| 会话输入框的模型菜单 | 提供商分组按同一顺序出现，前两行同样是 DeepSeek 账号 / DeepSeek |
| `/model` 弹窗 | 与输入框菜单同源同序 |
| 每个已打开的会话 | 会话级目录跟随同一个目录源，旧会话与新会话都立即更新 |

排序**只影响显示顺序**：提供商设置、API Key、模型列表、默认模型都不动。

## 为什么三处能一致

DSH 里这两条链路本来是分开的：

- 设置页的卡片顺序来自 Host 的**可配置提供商目录**（账号、官方优先，其余按目录顺序）；
- 聊天框的模型菜单和 `/model` 来自**会话模型目录**（`ctx.modelDirectories` 里一份共享的
  provider groups），而选择器自己又把「DeepSeek 账号 / DeepSeek 官方」钉在头两行。

插件两头都接上：设置页用 CSS `order` 改卡片显示顺序；浏览器侧拿到那份共享目录后，把
`groups` 按保存的顺序重排（钉住的两项交给选择器自己排）。所以两边看到的是同一套结果。

## 顺序存在哪里

写进当前 profile 的配置文件，字段名 `providerOrder`：

```yaml
- id: model-provider-order
  name: "@local/dsh-model-provider-order"
  config:
    providerOrder:
      - mistral
      - opendesign-go
      - opencode-go
```

重启 DSH 后仍然有效，也可以直接手改这个文件。「恢复默认顺序」会把这个字段整段删掉。

## 怎么做到的

| 接缝 | 用途 |
|---|---|
| `settings.models.provider-card`（keyed，`entryKey = row.adapterNs`） | 每张提供商卡片里的扩展位：插件从这里拿到自己所在的 `<li>`，挂拖动与键盘手势 |
| `settings.models.footer` | 页面底部的提示、状态行与「恢复默认顺序」 |
| `ctx.configForms.get('model-provider-order')` | 读写本插件的 volatile Config 字段，走设置页同一套传输与版本栅栏 |
| `ctx.modelDirectories` → `catalog.store` | 共享模型目录；重排其中的 `groups`，模型菜单与 `/model` 随之更新 |
| 行的 `style.order` | 宿主 `.rows` 是 flex 列（`gap: 12px`），设置 `order` 即可改显示顺序 |

几个刻意的细节：

- **钉住的提供商**：`deepseek-account`、`deepseek-official` 不写进保存的数组，读取时也会被过滤掉
  （旧版本存过也不算数），保证设置页和模型菜单的规则永远一致。
- **插入线**画在卡片之间的间隙里（伪元素），不用 `inset` 阴影 —— 宿主卡片是 20px 大圆角，
  inset 线会被圆角切成一圈边光。
- **按钮让路**：标题行里的 `button`、`input`、`[role="switch"]` 等交互控件不触发拖动；
  按下到拖动有 6px 阈值，避免误触；按下后临时关闭这段文字的选择，防止拖动变成选字。
- **指针兜底**：`setPointerCapture` + `pointercancel` / `blur` / `visibilitychange` 都会取消拖动，
  拖到窗口外松手不会卡在「拖动态」。
- **乐观更新**：落点先应用、再写配置，写入失败自动回滚并提示；写入期间忽略旧的设置快照，
  避免顺序闪回。
- **未托管的适配器族**：除了内置的 4 个 `llm-*` 命名空间，还会跟随设置镜像里其它 `llm-*` 命名空间，
  将来新增适配器族也能自动获得拖动钮。
- **文案与无障碍**：拖动钮是 `button`，带提供商名字、快捷键声明与说明；落点与移动结果通过
  `role="status"` 播报；主题色与焦点环全部走 DSH 的 `--dsw-*` 令牌。

## 已知限制

- **DeepSeek 账号 / DeepSeek 官方不可排序**：DSH 的模型菜单把这两行写死在头两位，插件改不了；
  为了两边一致，设置页也把这两行固定、不提供拖动。
- **视觉顺序用 CSS `order` 实现**：页面的 Tab 焦点顺序与读屏顺序仍是 DSH 自带的顺序。
  排序是"看起来"的顺序，不是无障碍树里的顺序。
- **首启姿态的 setup 卡**没有标题行，因此没有拖动钮（它仍然参与排序）；把该提供商的密钥配好后
  卡片变成普通行，拖动钮就会出现。
- **触摸屏**：在标题行上竖向拖动会优先被浏览器当成页面滚动，触屏请用左下角拖动钮 + 方向键。
- **依赖宿主布局**：如果未来 DSH 把 `.rows` 改掉、或删掉这两个扩展位，功能会静默退化成
  "没有拖动"；保存的顺序仍然在配置文件里，不会丢。
- **单次拖动不跨出可视区**：拖动到边缘会自动滚动，但一次拖动只落一个位置；条目很多时分几次调整。
- 排序数据只对本 profile 生效，不跟随账号同步。

## 验证

```sh
npm run verify
# = node --check index.js && node --check client.js && node tools/verify-core.mjs
```

自检覆盖（不依赖浏览器）：清单与 locale 结构、图标/详情页资源、以及三组排序纯函数
（钉住过滤、落槽计划、目录分组重排）的边界与幂等性。**UI 层仍需人工看一眼**，建议：

1. 设置 → 模型：前两行没有拖动钮，其余行悬停出现拖动钮；
2. 拖动一行：蓝线跟随、落点正确，松手后顺序变化并出现绿色"已保存"；
3. 刷新页面、重启 DSH：顺序保持；
4. 打开会话输入框的模型菜单与 `/model`：提供商顺序与设置页一致（前两行仍是 DeepSeek）；
5. 点「恢复默认顺序」：回到自带排列，三处一起恢复；
6. 把窗口调成深色主题与窄宽度，确认没有溢出。

## 兼容性

| 项 | 值 |
|---|---|
| 声明支持 | DSH `^0.3.0-rc.2`（`engines.dsh`） |
| 最近核对 | DSH `0.3.0-rc.2` |
| 设置页 | `settings.section` = `models`；子槽 `settings.models.provider-card`（keyed）、`settings.models.footer`（list） |
| 卡片行 | 宿主的 `.rows`（flex 列，`gap: 12px`）与行 `<li>`；插件只写自己的 `style.order` |
| 设置传输 | `volatile` Config 字段经 `ctx.configForms` 读写，落在 profile 的 `cordis.patch.yml` |
| 模型菜单 | `ctx.modelDirectories.catalog.store` 的 provider groups；钉住项由选择器 `orderModelProviders` 决定 |
| 钉住的提供商 | `deepseek-account`、`deepseek-official` |

这些接缝没有官方的兼容承诺：DSH 升级后如果改名，功能会静默退化成"没有拖动/顺序不变"。
升级 DSH 后建议跑一次自检，并按上面的清单点一遍。

## 目录

```
index.js            Host 半：volatile Config（providerOrder）
client.js           浏览器半：拖动层、设置页 UI、模型目录重排
cordis.patch.yml    bundle 补丁：插入 model-provider-order 这一行
locale/*.json       插件市场与插件详情页的展示信息（8 种语言）
docs/               详情页图片
tools/verify-core.mjs  自检脚本
icon.svg            插件图标
```

## 许可证

[MIT](LICENSE) © 2026 Rayzenchen

# 第三方声明

本文件说明 CallerWiki 的上游集成与再分发注意事项。它不是法律意见，也不代表已确认所有第三方再分发条款都已清理。MIT 许可证适用于 CallerWiki 原创源码；分发可选第三方运行时、二进制或容器镜像前，请审查上游条款。

## 概要

本仓库不内嵌任何第三方源码树、依赖目录、软件包归档、SDK 二进制、专有运行时、容器镜像、字体、徽标、截图或真实数据集；唯一由第三方代码编译而成的交付物是固定版本的图谱浏览器静态资产（见下文）。运行时不安装或执行第三方 npm 包，服务端仍以 Node.js 内置模块为主。应用核心测试只使用 Node.js 内置模块和回环 fixture。Node.js 本身是运行前提，不随项目分发。

项目自有源码、测试、文档、CSS、JavaScript 和合成 fixture 均按 MIT 许可证提供。参见 [LICENSE](LICENSE)。

## 图谱浏览器资产

`assets/graph.js`、`assets/graph-worker.js` 与 `assets/graph.css` 由 [`graph/`](graph/) 中的固定版本源码构建并提交。它们只包含下列 MIT 许可包及其传递依赖的打包代码；版本、tarball URL、SHA-512 完整性值与产物哈希记录在 [`graph/package-lock.json`](graph/package-lock.json) 和 [`graph/manifest.json`](graph/manifest.json)。安装只使用官方 npm registry `https://registry.npmjs.org/`，且 `.npmrc` 固定 `ignore-scripts=true`。`node_modules/` 与 npm 缓存不属于提交内容或运行时镜像。

| 包 | 版本 | 许可证 | 用途 |
| --- | --- | --- | --- |
| Sigma.js (`sigma`) | 4.1.4 | MIT | WebGL 图渲染 |
| Graphology (`graphology`) | 0.26.0 | MIT | 图数据结构与邻接 |
| Graphology ForceAtlas2 (`graphology-layout-forceatlas2`) | 0.10.1 | MIT | Worker 布局 |
| Graphology utils (`graphology-utils`) | 2.5.2 | MIT | 间接运行时依赖 |
| Graphology types (`graphology-types`) | 0.24.8 | MIT | 间接类型依赖 |
| `events` | 3.3.0 | MIT | 间接运行时依赖 |
| esbuild | 0.28.2 | MIT | 仅构建时打包，不随浏览器加载 |

ForceAtlas2 参考：Mathieu Jacomy, Tommaso Venturini, Sebastien Heymann and Mathieu Bastian, “ForceAtlas2, a Continuous Graph Layout Algorithm for Handy Network Visualization Designed for the Gephi Software”, PLoS ONE 9(6): e98679, 2014, <https://doi.org/10.1371/journal.pone.0098679>。

上述打包包的版权声明：

- Sigma.js：Copyright (C) 2012-2026, Alexis Jacomy, Guillaume Plique, Benoît Simard — <https://www.sigmajs.org>
- Graphology、Graphology ForceAtlas2、Graphology utils：Copyright (c) 2016-2021 Guillaume Plique (Yomguithereal)
- Graphology types：Copyright (c) 2020-2021 Guillaume Plique (Yomguithereal)
- events：Copyright Joyent, Inc. and other Node contributors
- esbuild：Copyright (c) 2020 Evan Wallace

MIT License：

> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.

## 可选 FNS 集成

- 上游项目：`haierkeys/fast-note-sync-service`
- 相关上游标签：`3.7.2`
- 上游许可证：Apache License 2.0（已在上游仓库 `3.7.2` 标签的 `LICENSE` 中核对）
- 上游链接：
  - https://github.com/haierkeys/fast-note-sync-service/tree/3.7.2
  - https://github.com/haierkeys/fast-note-sync-service/blob/3.7.2/LICENSE

可选适配器、Compose 示例和配置渲染器仅按名称引用上游服务，不复制其源码、配置、镜像或数据库。Compose 文件通过引用拉取上游镜像标签；涉及该服务的容器镜像或包的分发方必须独立核对镜像来源、digest、声明和 Apache-2.0 义务。默认 caller-only 工作流不需要 FNS。

## 可选编译器集成

- 上游包：`llm-wiki-compiler`
- 相关版本：`1.8.0`
- 上游项目：https://github.com/atomicstrata/llm-wiki-compiler
- 软件包元数据许可证：MIT（按公开 npm registry 和 `1.8.0` 版本包内 `LICENSE` 记录）

本仓库只包含原创适配器代码和文档，不包含上游编译器、其依赖树、package manifest、lockfile、已安装的 `node_modules` 目录、任何 SDK 或编译器容器镜像。用户可以自行决定单独安装上游 CLI。

上游包的传递依赖图中包含公开元数据使用非 SPDX、专有或另行协商条款的组件。本项目尚未审查或清理这些条款的再分发权限。维护者在打包、再分发或对外提供编译器运行时或镜像之前，必须完成该审查。缺少兼容外部 CLI 时，仓库中的编译器测试会跳过。

## 合成 Fixture

`fixtures/demo-vault/` 下的全部内容以及测试使用的合成身份均为本项目编写。它们都是虚构内容：名称、组织、金额、版本、地址、工单和凭据都是刻意不可用的示例，不包含真实用户、客户、员工或账户数据，并按项目 MIT 许可证提供。

## 编写的资产

除非文件自带单独声明，本仓库中的 JavaScript、CSS、SVG 插图、Markdown 和 CSV fixture 均为项目编写，适用上述 MIT 许可证。未来若加入第三方资产，必须保留其适用声明。

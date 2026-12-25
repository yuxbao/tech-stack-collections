---
title: {{TITLE}}
createTime: {{CREATE_TIME}}
permalink: {{PERMALINK}}
tags:
{{TAGS_YAML}}
---

一句话说清这个特性/API 是什么、在日常业务中解决什么问题。

## 核心概念

用最精炼的 2~3 条概括核心心智模型：

- **要点一**：==核心行为定义=={.info}
- **要点二**：适用边界与默认行为
- **要点三**：与相近概念的关键区别

## 最小可运行示例

<!-- 若集合为 golang / python / rust / kotlin，scaffold-note 会保留或替换为对应 REPL；Java/JS/TS 自动降级为标准代码块 -->
::: go-repl editable title="最小示例：修改参数观察输出"
```go
package main

import "fmt"

func main() {
	// 保持示例自包含、零外部依赖、15~30 行内
	fmt.Println("hello")
}
```
:::

核心执行过程拆解：

1. 说明第 1 步做了什么；
2. 说明关键语句触发的底层行为；
3. 说明输出结果与预期边界。

## 常见用法模式

::: code-tabs
@tab 基础写法
```go
// 常见标准用法
```

@tab 工程推荐写法
```go
// 带错误/超时/资源释放的生产写法
```
:::

## 易错点与最佳实践

> [!tip] 工程实践建议
> - 推荐做法（附一句原因）
> - 避免做法（附会引发的后果）

## 进阶延伸

<!-- 按需补充真实站内绝对 permalink（如 /golang/2qzk1z31/）或官方文档外链 -->
- 关联前置/进阶笔记：待补充真实站内链接
- 官方文档：待补充真实官方链接

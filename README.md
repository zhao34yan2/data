# 小智 ESP32 · 4.2 英寸 RLCD 天气站

基于微雪 Waveshare ESP32-S3-RLCD-4.2 开发板，在 400 × 300 单色反射屏上显示天气和室内温湿度，支持小智语音助手和番茄钟。

[天气站与硬件说明](https://github.com/zhao34yan2/data/blob/main/main/boards/waveshare-s3-rlcd-4.2/README.md) · [Windows 编译指南](https://github.com/zhao34yan2/data/blob/main/BUILD.md) · [小智中文文档](https://github.com/zhao34yan2/data/blob/main/README_zh.md)

## 选择源码

| 用途 | 分支 | 主要内容 |
| --- | --- | --- |
| 搭建天气站 | [main](https://github.com/zhao34yan2/data/tree/main) | 天气、温湿度、语音助手和番茄钟 |
| 试用 iPhone 通知 | [cy-waveshare-s3-rlcd-4.2.cc](https://github.com/zhao34yan2/data/tree/cy-waveshare-s3-rlcd-4.2.cc) | 在 main 基础上加入 Apple 通知中心服务（ANCS）相关代码 |

当前分支 `master` 用于项目导航。下载 ZIP 时，请先点开上表中的目标分支，再选择 **Code → Download ZIP**。

## 阅读源码

- [开发板目录](https://github.com/zhao34yan2/data/tree/main/main/boards/waveshare-s3-rlcd-4.2) 包含屏幕驱动、界面和外设配置。
- [功能模块](https://github.com/zhao34yan2/data/tree/main/main/boards/waveshare-s3-rlcd-4.2/managers) 包含天气、传感器、番茄钟和存储管理代码。
- [查看两个分支的差异](https://github.com/zhao34yan2/data/compare/main...cy-waveshare-s3-rlcd-4.2.cc) 可了解通知功能涉及的文件和改动。

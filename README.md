# 输入法壁纸

[English](README.en.md)

把图片做成 Windows 11 微软拼音候选框的背景图。

<p><picture><source media="(max-width: 600px)" srcset="examples/before-after.phone.webp"><img src="examples/before-after.webp" width="838" alt="左边是原图《戴珍珠耳环的少女》。直接设成背景，候选框里只剩鼻子和嘴。用输入法壁纸做过，整个头在候选字右边，字都看得清。"></picture><br><sub>两个候选框都是在 Windows 11 上打字时截的。</sub></p>

**[下载 ime-wallpaper.html](https://github.com/WeiGuang-2099/ime-wallpaper/releases/latest/download/ime-wallpaper.html)**（14 MB），双击，用 Edge 或 Chrome 打开就能用。

- **图片不上传。** 全在你自己的浏览器里处理，断网也能用。
- **不用安装。** 只有一个 HTML 文件。
- **自动找头、摆好。** 找到图里的人，把头缩小放在候选字右边，四周淡成从图里取的底色。
- **一次做很多张。** 一起拖进去，全部摆好，再一起导出。
- **检查看不看得清。** 每个字、每个按钮都量一遍。有看不清的，会说是第几个词、怎么改。

个人项目，和微软没有关系。

## 用法

<p><img src="examples/demo.webp" width="838" alt="把一张图拖进网页，它自动找到头，摆进候选框，再点导出图片。"></p>

动图里把找头的两三秒剪短了。

1. **放图。** 拖进网页，或者按 Ctrl+V 粘贴。高度、字号、每页几个，选成和输入法设置里一样，不然字会压在图上。
2. **挑样子。** 头像、全身或整张，浅色底或深色底。想调整就在候选框里拖图，滚轮缩放。改坏了点“撤销”。
3. **导出。** 点“导出图片”，照页面上的步骤到系统设置里选上。

头没找对，点“看整张图”，从头的中间按住往外拉，重新圈。图上有大字，选“整张”。

## 更多例子

| 原图 | 候选框 |
| :---: | :---: |
| <img src="examples/wanderer-from.webp" width="94" alt="雾海上的旅人"> | <img src="examples/wanderer.webp" width="634" alt="浅色底的候选框，旅人的全身在候选字右边"> |
| <img src="examples/wave-from.webp" width="120" alt="神奈川冲浪里"> | <img src="examples/wave.webp" width="634" alt="浅色底的候选框，整张画在候选字右边"> |

上面选的是“全身”，下面选的是“整张”，大小和位置都没有手动调过。这两个候选框是网页里的预览。

## 为什么做这个

Windows 11 的候选框能换背景图，可是有些图放进去就是不合适。候选框又宽又矮，系统只露出图正中间的一条，脸常常在外面，字还压在图上。系统设置里不能裁，也不能挪，要保存了再打字，才知道是什么样。

找了一圈，没找到合适的工具，就自己做了一个。手机壁纸、电脑壁纸、头像，放进去都能用。

## 图片不出本机

图只在你的浏览器里读，做好的直接存进“下载”。这个网页没有服务器，从放图到导出，不会发出任何网络请求。网页开头还写了一条规则（Content-Security-Policy），万一哪段代码不小心去联网，浏览器会拦下来。

代码全在这里，按 AGPL-3.0 开源：谁都能看它做了什么，别人改过再发布的版本，也得公开源码。不放心下载的那个，可以[自己打包](#自己打包)。

## 系统和浏览器

- 系统：Windows 11 22H2 或更新
- 输入法：系统自带的微软拼音
- 浏览器：Edge 或 Chrome，131 或更新。Firefox 没试过
- 图片：JPG、PNG、WebP、AVIF、BMP，GIF 取第一帧

## 常见问题

**设好了，打字时没变化？**
多半是开着“使用以前版本的微软拼音”。右键任务栏右边的“中”或“英”，点“设置”，在“常规”里关掉它。

**过几天背景没了？**
系统只记图片放在哪儿，不会另存一份。图挪走了、删掉了，背景也就没了。别留在“下载”里，放到一个不会动的文件夹。

**字压在图上？**
先看网页里的高度、字号、每页几个，和输入法设置里是不是一样。打整句时候选框会变宽，最后一个词可能压到图，把图往右拖一点，或者缩小一点。

**怎么换回原来的样子？**
在同一个设置页里选回原来的主题。所以第一次设之前先截个图，记下原来用的是哪个。

**别的输入法能用吗？**
不能。大小和位置都是照微软拼音的候选框算的。

**手机照片打不开？**
多半是 HEIC 格式，浏览器读不了。在手机上打开照片截个图，用截图就行。

**一个网页怎么有 14 MB？**
找头的模型和跑模型的程序都装在里面，所以不用联网。

**AGPL 管不管我做出来的图？**
不管，它只管这个工具的代码。图能不能公开用，看原图的版权。

别的问题，或者有图没摆好，[提个 Issue](https://github.com/WeiGuang-2099/ime-wallpaper/issues/new/choose)。

## 自己打包

需要 [Node.js](https://nodejs.org/) 24 以上。

```bash
npm install
npm run build
```

得到 `dist/输入法壁纸.html`，和下载的那个一样。

## 开发

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 本地开发服务器 |
| `npm test` | 测试 |
| `npm run check` | 类型检查 |

`src/core` 负责识别、排版和合成，不依赖浏览器。`src/ui` 是界面。

## 许可证

[AGPL-3.0](LICENSE)，Copyright (C) 2026 WeiGuang-2099

`models` 里的三个文件是别人做的：[anime_head_detection](https://huggingface.co/deepghs/anime_head_detection)（AGPL-3.0）、[YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet)（MIT）和 [lbpcascade_animeface](https://github.com/nagadomi/lbpcascade_animeface)（MIT）。声明全文见 [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt)。

例子里的画都已进入公有领域：维米尔《戴珍珠耳环的少女》、弗里德里希《雾海上的旅人》、葛饰北斋《神奈川冲浪里》。

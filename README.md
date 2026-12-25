# 输入法壁纸

[English](README.en.md)

把图片做成 Windows 11 微软拼音候选框的背景图。

| 原图 | 候选框 |
| :---: | :---: |
| <img src="examples/girl-from.webp" width="84" alt="戴珍珠耳环的少女"> | <img src="examples/girl.webp" width="634" alt="深色底的候选框，少女的头在候选字右边"> |
| <img src="examples/wanderer-from.webp" width="94" alt="雾海上的旅人"> | <img src="examples/wanderer.webp" width="634" alt="浅色底的候选框，旅人的全身在候选字右边"> |
| <img src="examples/wave-from.webp" width="120" alt="神奈川冲浪里"> | <img src="examples/wave.webp" width="634" alt="浅色底的候选框，整张画在候选字右边"> |

右边是网页里的预览，从上到下选的是深色底的“头像”、浅色底的“全身”和“整张”，大小和位置都没有手动调过。

放进一张图，它会找到人物的头，缩小后摆在候选字右边的空位，四周淡成从图里取的底色，并检查每个字看不看得清。导出的 PNG 在系统设置里选上就能用。

只有一个 HTML 文件，不用联网，图片不会上传。个人项目，和微软没有关系。

## 下载

[ime-wallpaper.html](https://github.com/WeiGuang-2099/ime-wallpaper/releases/latest/download/ime-wallpaper.html)，14 MB。下载后双击，用 Edge 或 Chrome 打开就能用，不用装别的。

## 用法

1. 把图拖进网页，或者按 Ctrl+V 粘贴。
2. 高度、字号、每页几个，选成和输入法设置里一样，不然字会压在图上。
3. 挑一种样子，底色也能换。想调整就在候选框里拖图，滚轮缩放。改坏了点“撤销”。
4. 点“导出图片”，照页面上的步骤到系统设置里选上。

头没找对，点“看整张图”，从头的中间按住往外拉，重新圈。图上有大字，选“整张”。

也可以一次放很多张：全部摆好排成一面，点哪张改哪张，最后一起导出成一个压缩包。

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

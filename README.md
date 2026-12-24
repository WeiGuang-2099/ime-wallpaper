# 输入法壁纸

把图片做成 Windows 11 微软拼音候选框的背景图。

| 原图 | 候选框 |
| :---: | :---: |
| <img src="examples/girl-from.webp" width="84" alt="戴珍珠耳环的少女"> | <img src="examples/girl.webp" width="634" alt="深色底的候选框，少女的头在候选字右边"> |
| <img src="examples/wanderer-from.webp" width="94" alt="雾海上的旅人"> | <img src="examples/wanderer.webp" width="634" alt="浅色底的候选框，旅人的全身在候选字右边"> |
| <img src="examples/wave-from.webp" width="120" alt="神奈川冲浪里"> | <img src="examples/wave.webp" width="634" alt="浅色底的候选框，整张画在候选字右边"> |

右边是网页里的预览，从上到下选的是“深色底”“露全身”“整张放进去”，大小和位置都没有手动调过。

放进一张图，它会找到人物的头，缩小后摆在候选字右边的空位，四周淡成从图里取的底色，并检查每个字看不看得清。导出的 PNG 在系统设置里选上就能用。

打包出来只有一个 HTML 文件，双击打开，不用联网，图片不会上传。个人项目，和微软没有关系。

## 打包

需要 [Node.js](https://nodejs.org/) 24 以上。

```bash
npm install
npm run build
```

得到 `dist/输入法壁纸.html`。

自动找头要用三个模型文件。打包前下载好，按下面的名字放进 `models` 文件夹：

| 文件名 | 下载 | 许可证 |
| --- | --- | --- |
| `head.onnx` | [anime_head_detection](https://huggingface.co/deepghs/anime_head_detection/blob/main/head_detect_v1.6_t_yv9/model.onnx) | AGPL-3.0 |
| `yunet.onnx` | [YuNet](https://github.com/opencv/opencv_zoo/blob/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx) | MIT |
| `lbpcascade_animeface.xml` | [lbpcascade_animeface](https://github.com/nagadomi/lbpcascade_animeface/blob/master/lbpcascade_animeface.xml) | MIT |

不放也能打包，只是头要自己圈。

## 用法

1. 把图拖进网页，或者按 Ctrl+V 粘贴。
2. 最上面的高度、字号、每页几个，选成和输入法设置里一样，不然字会压在图上。
3. 挑一种样子。想调整就在候选框里拖图，滚轮缩放。
4. 点“导出图片”，照页面上的步骤到系统设置里选上。

头没找对，就在原图上从头的中间按住往外拉，重新圈。图上有大字，选“整张放进去”。

## 开发

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 本地开发服务器 |
| `npm test` | 测试 |
| `npm run check` | 类型检查 |

`src/core` 负责识别、排版和合成，不依赖浏览器。`src/ui` 是界面。

## 许可证

[AGPL-3.0](LICENSE)，Copyright (C) 2026 WeiGuang-2099

例子里的画都已进入公有领域：维米尔《戴珍珠耳环的少女》、弗里德里希《雾海上的旅人》、葛饰北斋《神奈川冲浪里》。

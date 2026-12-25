# IME Wallpaper

[中文](README.md)

Turn a picture into a background for the Microsoft Pinyin candidate window on Windows 11.

| Picture | Candidate window |
| :---: | :---: |
| <img src="examples/girl-from.webp" width="84" alt="Girl with a Pearl Earring"> | <img src="examples/girl.webp" width="634" alt="A dark candidate window with the girl's head to the right of the words"> |
| <img src="examples/wanderer-from.webp" width="94" alt="Wanderer above the Sea of Fog"> | <img src="examples/wanderer.webp" width="634" alt="A light candidate window with the wanderer's full figure to the right of the words"> |
| <img src="examples/wave-from.webp" width="120" alt="The Great Wave off Kanagawa"> | <img src="examples/wave.webp" width="634" alt="A light candidate window with the whole print to the right of the words"> |

On the right is the preview in the page. From top to bottom the looks are “Head” on a dark color, “Body” on a light color and “Whole” on a light color. Size and position were not adjusted by hand.

Give it a picture and it finds the person's head, scales it down, places it in the empty space to the right of the words, fades the edges into a color taken from the picture, and checks that every word is easy to read. To use the exported PNG, choose it in Windows Settings.

It is a single HTML file that works offline. Your pictures are not uploaded. This is a personal project, not affiliated with Microsoft.

## Download

[ime-wallpaper.html](https://github.com/WeiGuang-2099/ime-wallpaper/releases/latest/download/ime-wallpaper.html), 14 MB. Double-click the downloaded file to open it in Edge or Chrome. There is nothing else to install. It opens in English or Chinese to match your browser, and you can switch at the top of the page.

## How to use it

1. Drag a picture into the page, or paste it with Ctrl+V.
2. Set the height, font size and number of candidates to match your IME settings. Otherwise the words will sit on top of the picture.
3. Pick a look. You can change the color too. To adjust it, drag the picture inside the candidate window, or scroll to resize it. If you don't like a change, click “Undo”.
4. Click “Export picture”, then follow the steps on the page to choose it in Windows Settings.

If it found the wrong head, click “See whole picture”, press in the middle of the head you want and drag outward to circle it. For pictures with large lettering, pick “Whole”.

You can also add many pictures at once. They are all laid out on one page. Click any of them to edit it, then export them all as one ZIP file.

## Build it yourself

You need [Node.js](https://nodejs.org/) 24 or later.

```bash
npm install
npm run build
```

This gives you `dist/输入法壁纸.html`, the same file as the download.

## Development

| Command | What it does |
| --- | --- |
| `npm run dev` | Local development server |
| `npm test` | Tests |
| `npm run check` | Type check |

`src/core` does the recognition, layout and compositing and doesn't depend on the browser. `src/ui` is the interface.

## License

[AGPL-3.0](LICENSE), Copyright (C) 2026 WeiGuang-2099

The three files in `models` were made by other people: [anime_head_detection](https://huggingface.co/deepghs/anime_head_detection) (AGPL-3.0), [YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) (MIT) and [lbpcascade_animeface](https://github.com/nagadomi/lbpcascade_animeface) (MIT). The full notices are in [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt).

The paintings in the examples are in the public domain: *Girl with a Pearl Earring* by Vermeer, *Wanderer above the Sea of Fog* by Friedrich and *The Great Wave off Kanagawa* by Hokusai.

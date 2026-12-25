# IME Wallpaper

[中文](README.md)

Turn a picture into a background for the Microsoft Pinyin candidate window on Windows 11.

<p><picture><source media="(max-width: 600px)" srcset="examples/before-after.phone.en.webp"><img src="examples/before-after.en.webp" width="838" alt="On the left is the painting, Girl with a Pearl Earring. Set as the background directly, only her nose and mouth show in the candidate window. Made with IME Wallpaper, her whole head sits to the right of the words, and every word is readable."></picture><br><sub>Both candidate windows are real screenshots from Windows 11.</sub></p>

**[Download ime-wallpaper.html](https://github.com/WeiGuang-2099/ime-wallpaper/releases/latest/download/ime-wallpaper.html)** (14 MB). Double-click the file to open it in Edge or Chrome. It opens in English or Chinese to match your browser, and you can switch at the top of the page.

- **Your pictures are not uploaded.** Everything happens in your own browser, so it works offline too.
- **There is nothing to install.** It is a single HTML file.
- **It finds the head and places it for you.** The head is scaled down to sit to the right of the words, and the edges fade into a color taken from the picture.
- **You can do many at once.** Drag them all in, let it lay them all out, then export them together.
- **It checks that everything is readable.** Every word and every button is measured. If a word is hard to read, it tells you which one and what to change.

This is a personal project, not affiliated with Microsoft.

## How to use it

<p><img src="examples/demo.en.webp" width="838" alt="A picture is dragged into the page. The page finds the head, places it in the candidate window, and the picture is exported."></p>

Finding the head takes two or three seconds. That part is cut short here.

1. **Add a picture.** Drag it into the page, or paste it with Ctrl+V. Set the height, font size and number of candidates to match your IME settings. Otherwise the words will sit on top of the picture.
2. **Pick a look.** “Head”, “Body” or “Whole”, on a light or a dark color. To adjust it, drag the picture inside the candidate window, or scroll to resize it. If you don't like a change, click “Undo”.
3. **Export it.** Click “Export picture”, then follow the steps on the page to choose it in Windows Settings.

If it found the wrong head, click “See whole picture”, press in the middle of the head you want and drag outward to circle it. For pictures with large lettering, pick “Whole”.

## More examples

| Picture | Candidate window |
| :---: | :---: |
| <img src="examples/wanderer-from.webp" width="94" alt="Wanderer above the Sea of Fog"> | <img src="examples/wanderer.webp" width="634" alt="A light candidate window with the wanderer's full figure to the right of the words"> |
| <img src="examples/wave-from.webp" width="120" alt="The Great Wave off Kanagawa"> | <img src="examples/wave.webp" width="634" alt="A light candidate window with the whole print to the right of the words"> |

The first one uses “Body” and the second one “Whole”. Size and position were not adjusted by hand. These two windows are previews from the page.

## Why I made this

The candidate window in Windows 11 can have a background picture, but some pictures just don't fit. The window is wide and low, and Windows shows only a strip across the middle of the picture. The face is often outside that strip, and the words end up on top of the picture. Windows Settings can't crop it or move it, and you only see how it looks after you save and start typing.

I looked around, didn't find a tool that did what I wanted, and made one. Phone wallpapers, desktop wallpapers and profile pictures all work.

## Your pictures stay on your computer

Your picture is only read inside your browser, and the result is saved straight to Downloads. There is no server behind the page. From adding a picture to exporting it, the page makes no network requests. There is also a rule at the top of the page, a Content-Security-Policy, that makes the browser block any request the code might make by accident.

All the code is here, under AGPL-3.0. Anyone can see what it does, and anyone who publishes a changed version has to publish its source code too. If you'd rather not trust the download, [build it yourself](#build-it-yourself).

## What it works with

- System: Windows 11 22H2 or later
- IME: the Microsoft Pinyin that comes with Windows
- Browser: Edge or Chrome, 131 or later. Not tried in Firefox
- Pictures: JPG, PNG, WebP, AVIF, BMP, and the first frame of a GIF

## Common questions

**I set it up, but nothing changes when I type.**
“Use previous version of Microsoft Pinyin” is probably on. Right-click 中 or 英 at the right end of the taskbar, click “Settings”, and turn it off under “General”.

**The background disappeared after a few days.**
Windows only remembers where the picture is. It doesn't keep a copy. If the picture is moved or deleted, the background goes with it. Don't leave it in Downloads. Put it in a folder that will stay where it is.

**The words are on top of the picture.**
First check that the height, font size and number of candidates in the page match your IME settings. The window gets wider when you type a whole sentence, so the last word may touch the picture. Drag the picture right a little, or make it smaller.

**How do I go back to how it was?**
Choose your old theme on the same settings page. Take a screenshot of that page before you change anything, so you know which one it was.

**Does it work with other IMEs?**
No. Size and position are worked out for the Microsoft Pinyin candidate window.

**A photo from my phone won't open.**
It is probably a HEIC file, which browsers can't read. Open the photo on your phone, take a screenshot and use that.

**Why is a web page 14 MB?**
The models that find the head, and the program that runs them, are inside the file. That is why it works offline.

**Does the AGPL apply to the pictures I make?**
No, it only covers the code of this tool. Whether you can publish a picture depends on the rights to the original.

For anything else, or if a picture came out wrong, [open an issue](https://github.com/WeiGuang-2099/ime-wallpaper/issues/new/choose).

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

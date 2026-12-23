import { CANVAS_HEIGHT, CANVAS_WIDTH } from './core/canvas.ts';

const note = document.querySelector('p');
if (note) note.textContent = `界面还在设计，选定之后再写。成品图的大小是 ${CANVAS_WIDTH} x ${CANVAS_HEIGHT}。`;

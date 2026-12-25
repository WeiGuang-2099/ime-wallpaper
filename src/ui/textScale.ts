// 系统的"文本大小"（设置 > 辅助功能）放大到几倍。真的候选框里，字会跟着它变大。
// 浏览器会照着它把整个网页放大，所以 devicePixelRatio 里也有它。加上 text-scale 这个标签，浏览器就不放大了，前后一比就是几倍。
// 加上马上去掉，来不及画，看不到闪。不认识这个标签的旧浏览器前后一样，就当没有放大。
export function readTextScale(): number {
  const tag = document.createElement('meta');
  tag.name = 'text-scale';
  tag.content = 'scale';
  const enlarged = devicePixelRatio;
  document.head.append(tag);
  const plain = devicePixelRatio;
  tag.remove();
  return Math.round((enlarged / plain) * 100) / 100; // 系统里是 1% 一档
}

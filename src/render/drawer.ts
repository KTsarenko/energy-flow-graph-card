/**
 * Верх панелі drawer у координатах полотна. Під вузлом, якщо влазить; інакше над ним, якщо там є місце.
 * Коли не влазить ніде, лишається під вузлом, а картка росте на час, поки панель відкрита.
 */
export function drawerTop(box: { y: number; h: number }, height: number, canvasH: number, gap: number): number {
  const below = box.y + box.h + gap;
  const above = box.y - gap - height;
  return below + height > canvasH && above >= 0 ? above : below;
}

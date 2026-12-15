# Режет лист иконок лута из Gemini (assets/loot_sheet_ref.jpg, сетка 3x2 на белом) на PNG с прозрачным фоном.
# Фон: белые пиксели, связанные с краем листа; белое внутри предметов (пояски вазы) остаётся.
import sys
import numpy as np
from PIL import Image
from scipy import ndimage

SRC, OUT = 'assets/loot_sheet_ref.jpg', 'assets/loot'
ORDER = ['coins', 'ruby', 'ingot', 'crown', 'vase', 'cage']   # слева направо, сверху вниз
MAX = 192   # px по длинной стороне

img = np.asarray(Image.open(SRC).convert('RGB')).astype(int)
white = (img.min(axis=2) > 225)
lab, _ = ndimage.label(white)
edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
bg = np.isin(lab, list(edge))
fg = ndimage.binary_opening(~bg, iterations=2)
blobs, n = ndimage.label(fg)
sizes = ndimage.sum(fg, blobs, range(1, n + 1))
keep = np.argsort(sizes)[::-1][:6] + 1
boxes = [ndimage.find_objects((blobs == k).astype(int))[0] for k in keep]
h = img.shape[0]
boxes.sort(key=lambda b: (b[0].start > h / 2, b[1].start))   # ряд, потом колонка
alpha = ndimage.gaussian_filter((~bg).astype(float), 1) * 255
rgba = np.dstack([img, alpha]).clip(0, 255).astype(np.uint8)
for name, (ys, xs) in zip(ORDER, boxes):
    pad = 4
    crop = Image.fromarray(rgba[max(0, ys.start - pad):ys.stop + pad, max(0, xs.start - pad):xs.stop + pad])
    crop.thumbnail((MAX, MAX), Image.LANCZOS)
    crop.save(f'{OUT}/{name}.png', optimize=True)
    print(name, crop.size)
assert len(boxes) == 6, 'нашлось меньше шести предметов'

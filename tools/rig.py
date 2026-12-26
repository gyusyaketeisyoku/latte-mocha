"""歩く・走る動き用の部品(頭・胴・脚・しっぽ)を、写真から切り出して作る。

  python tools/cutout.py のあとに  python tools/rig.py

脚・胴・しっぽは、写真の中で曲がっている部位を中心線に沿ってまっすぐに伸ばした帯にする。
ゲーム側(js/rig.js)が、その帯を関節に合わせてもう一度曲げて描く。
"""
import cv2
import numpy as np
from PIL import Image
from cutout import CATS, OUTLINES, close_eyes, load, parse, recolor, save, smooth


def curve(pts, n):
    """点列を通るなめらかな曲線(Catmull-Rom)を n 等分する。"""
    p = np.array(pts, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for i in range(1, len(p) - 2):
        t = np.linspace(0, 1, 60, endpoint=False)[:, None]
        a, b, c, d = p[i - 1:i + 3]
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3))
    out = np.vstack(out + [p[-2:-1]])
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(out[:, :2], axis=0).T))]
    u = np.linspace(0, s[-1], n)
    return np.stack([np.interp(u, s, out[:, k]) for k in range(out.shape[1])], 1)


def strip(rgb, pts, length, width):
    """中心線 (x, y, 半分の幅) に沿って写真を伸ばす。戻り値は length 行 × width 列。"""
    c = curve(pts, length)
    d = np.gradient(c[:, :2], axis=0)
    d = cv2.GaussianBlur(d, (1, 41), 0)
    d /= np.hypot(d[:, 0], d[:, 1])[:, None]
    v = np.linspace(-1, 1, width)[None, :]
    x = c[:, 0:1] - d[:, 1:2] * c[:, 2:3] * v
    y = c[:, 1:2] + d[:, 0:1] * c[:, 2:3] * v
    return cv2.remap(rgb, x.astype(np.float32), y.astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)


def fur_edge(mask, seed=0, length=9):
    """輪郭を毛先のように細かくほぐす。"""
    h, w = mask.shape
    rng = np.random.default_rng(seed)
    n = [cv2.GaussianBlur(rng.normal(0, 1, (h, w)).astype(np.float32), (0, 0), 3.2) for _ in range(2)]
    n = [a / a.std() * length * 0.3 for a in n]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    m = cv2.remap(cv2.GaussianBlur(mask, (0, 0), 1.6), xx + n[0], yy + n[1], cv2.INTER_LINEAR)
    return cv2.GaussianBlur(m, (0, 0), 0.9)


def rgba(rgb, alpha):
    return Image.fromarray(np.dstack([np.clip(rgb, 0, 255).astype(np.uint8), alpha.astype(np.uint8)]), "RGBA")


def shade(rgb, across, dark):
    """across: 0(上・手前)..1(下・奥) の配列。端を少し暗くして丸みを出す。"""
    return rgb * (1 - dark * across[..., None])


def limb(rgb, seed, top=0.3):
    """脚の帯(上端 = 付け根、下端 = つま先)。"""
    h, w = rgb.shape[:2]
    m = np.zeros((h, w), np.uint8)
    pad = 14
    cv2.rectangle(m, (pad, 0), (w - pad - 1, h - 60), 255, -1)
    cv2.ellipse(m, (w // 2, h - 62), (w // 2 - pad, 50), 0, 0, 360, 255, -1)
    a = fur_edge(m, seed).astype(float)
    fade = np.clip(np.arange(h) / (h * top), 0, 1)
    side = 1 - np.abs(np.linspace(-1, 1, w))[None, :] ** 2 * (1 - np.clip(np.arange(h) / (h * (top + 0.15)), 0, 1))[:, None]
    a *= (fade * fade * (3 - 2 * fade))[:, None] * np.clip(side, 0, 1)  # 付け根は胴になじませる
    v = np.abs(np.linspace(-1, 1, w))[None, :] ** 3 * np.ones((h, 1))
    return rgba(shade(rgb.astype(float), v, 0.3), a)


def tail(rgb, seed):
    h, w = rgb.shape[:2]  # 上端 = 付け根、下端 = 先
    m = np.zeros((h, w), np.uint8)
    cv2.rectangle(m, (12, 0), (w - 13, h - w // 2), 255, -1)
    cv2.ellipse(m, (w // 2, h - w // 2), (w // 2 - 12, w // 2 - 12), 0, 0, 360, 255, -1)
    v = np.abs(np.linspace(-1, 1, w))[None, :] ** 3 * np.ones((h, 1))
    return rgba(shade(rgb.astype(float), v, 0.28), fur_edge(m, seed, 16))


def torso(rgb, outline, seed):
    """横向きの胴。左が胸、右がお尻、上が背中。"""
    h, w = rgb.shape[:2]
    m = np.zeros((h, w), np.uint8)
    cv2.fillPoly(m, [smooth(parse(outline))], 255)
    y = np.linspace(0, 1, h)[:, None] * np.ones((1, w))
    out = rgb.astype(float)
    out *= (1.05 - 0.3 * np.clip((y - 0.45) / 0.55, 0, 1) ** 1.6)[..., None]
    dist = cv2.distanceTransform(m, cv2.DIST_L2, 5)
    out *= (0.8 + 0.2 * np.clip(dist / 45, 0, 1))[..., None]
    return rgba(out, fur_edge(m, seed, 8))


def neck(body, x0, x1, y0, y1):
    """胴の前側から、肩と頭をつなぐ首の帯を作る(上端 = 肩、下端 = 頭、左 = 背中側)。"""
    part = cv2.resize(np.transpose(body[y0:y1, x0:x1].astype(np.uint8), (1, 0, 2))[::-1], (220, 300), interpolation=cv2.INTER_AREA)
    m = np.zeros((300, 220), np.uint8)
    cv2.rectangle(m, (14, 0), (205, 300), 255, -1)
    a = fur_edge(m, 6, 8).astype(float) * np.clip(np.arange(300) / 110, 0, 1)[:, None]
    v = np.linspace(-1, 1, 220)[None, :] * np.ones((300, 1))
    return rgba(shade(part.astype(float), np.abs(v) ** 3 * 0.6 + np.clip(v, 0, 1) * 0.4, 0.25), a)


def whiskers(im, muzzles, seed):
    """切り抜きで消えたひげを描き足す。muzzles: (x, y, 向き, 長さ)"""
    k = 3
    layer = np.zeros((im.height * k, im.width * k), np.uint8)
    rng = np.random.default_rng(seed)
    for x, y, side, length in muzzles:
        for i in range(7):
            a = np.radians(-16 + i * 8 + rng.uniform(-3, 3))
            n = length * rng.uniform(0.75, 1.05)
            t = np.linspace(0, 1, 24)
            px = x + rng.uniform(-14, 14) + side * (np.cos(a) * n * t)
            py = y + i * 5 - 14 + np.sin(a) * n * t + 22 * t**2
            pts = np.stack([px, py], 1) * k
            for j in range(23):
                cv2.line(layer, tuple(int(q) for q in pts[j]), tuple(int(q) for q in pts[j + 1]), int(235 * min(1, t[j] * 6 + 0.15) * (1 - t[j]) ** 0.6), 4 if j < 12 else 3, cv2.LINE_AA)
    layer = cv2.resize(layer, im.size, interpolation=cv2.INTER_AREA).astype(float) / 255
    a = np.array(im).astype(float)
    alpha = a[..., 3] / 255
    out = np.maximum(alpha, layer)
    a[..., :3] = a[..., :3] * (1 - layer[..., None]) + np.array([255, 252, 245]) * layer[..., None]
    a[..., 3] = out * 255
    return Image.fromarray(a.astype(np.uint8), "RGBA")


def head(name, num, outline, eyes, muzzle, whole, size=400, pad=170, tone=(1, 1, 1)):
    """左斜めを向いた顔を、首まわりの毛ごと切り出す。顔の外側は体に溶け込むように薄くしていく。

    whole: 同じ写真の全身の切り抜き名。その輪郭の外(背景)は使わない。
    """
    src = (255 * (np.array(load(num)) / 255.0) ** np.array(tone)).astype(np.uint8)
    pts = smooth(parse(outline), 2)
    m, body = (np.zeros(src.shape[:2], np.uint8) for _ in range(2))
    cv2.fillPoly(m, [pts], 255)
    cv2.fillPoly(body, [smooth(parse(OUTLINES[whole][2]), 2)], 255)
    m, body = cv2.erode(m, np.ones((5, 5), np.uint8)), cv2.erode(body, np.ones((13, 13), np.uint8))
    (x0, y0), (x1, y1) = pts.min(0) - 10, pts.max(0) + 10
    k = size / (y1 - y0)
    w = round((x1 - x0) * k)
    A = np.array([[k, 0, pad - x0 * k], [0, k, pad - y0 * k]])
    dim = (w + pad * 2, size + pad * 2)
    face, fur = (cv2.warpAffine(i, A, dim, flags=cv2.INTER_AREA) for i in (m, body))
    # 顔から離れるほど薄く。体のある右下へは長く、あごの先の側へは短く伸ばす
    yy, xx = np.mgrid[0:dim[1], 0:dim[0]].astype(float)
    ang = np.arctan2(yy - dim[1] / 2, xx - dim[0] / 2)
    reach = 8 + 125 * np.clip(np.cos(ang - 0.55), 0, 1) ** 2.2
    d = np.clip(1 - cv2.distanceTransform(255 - face, cv2.DIST_L2, 5) / reach, 0, 1)
    ruff = d * d * (3 - 2 * d) * (cv2.GaussianBlur(fur, (0, 0), 6) / 255.0) * np.clip((yy - pad - size * 0.42) / 70, 0, 1)
    a = np.maximum(fur_edge(face, 3, 4), ruff * 255)
    for suffix, rgb in (("", src), ("-closed", close_eyes(src, eyes, 1))):
        out = rgba(cv2.warpAffine(rgb, A, dim, flags=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC), a)
        out = whiskers(out, [(x * k + A[0, 2], y * k + A[1, 2], d, 125) for x, y, d in muzzle], 5)
        save(out, CATS / f"{name}-rig-head{suffix}.webp")


def harmonize(limb_rgb, body, box, top=0.62):
    """周波数分離: 毛の質感は残し、大まかな色と明るさだけを付け根ほど胴に合わせる。"""
    x0, y0, x1, y1 = box
    h, w = limb_rgb.shape[:2]
    want = cv2.resize(body[y0:y1, x0:x1].astype(np.float32), (w, h), interpolation=cv2.INTER_AREA)
    low = lambda i: cv2.GaussianBlur(i, (0, 0), 26)
    src = limb_rgb.astype(np.float32)
    t = np.clip(1 - np.arange(h) / (h * top), 0, 1)
    t = (t * t * (3 - 2 * t))[:, None, None]
    fine = src - low(src)
    return np.clip(low(src) * (1 - t) + low(want) * t + fine * (1 - 0.35 * t), 0, 255)


def flank(rgb, tops, w=900, h=520, pad=(30, 490)):
    """右向きの体の側面を、左向きの長方形に伸ばす。tops: (x, 背中のy, お腹のy) を胸からお尻へ。"""
    t = np.array(tops, float)
    c = curve(t, w)
    v = (np.arange(h)[:, None] - pad[0]) / (pad[1] - pad[0])
    v = np.clip(v, 0.015, 0.985)
    xx = np.repeat(c[None, :, 0], h, 0)
    yy = c[None, :, 1] + (c[None, :, 2] - c[None, :, 1]) * v
    return cv2.remap(rgb, xx.astype(np.float32), yy.astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)


def yawn():
    """お座りのモカの頭を、あくびの写真に差し替える。"""
    base = np.array(Image.open(CATS / "mocha-sit.webp").convert("RGBA")).astype(float)
    src = np.array(load("5468"))
    pts = smooth(parse("""1130,660 1150,648 1200,655 1240,650 1290,630 1350,615 1400,612 1440,625 1470,642 1510,640
        1515,660 1500,690 1520,740 1545,790 1555,840 1545,900 1525,960 1490,985 1400,1000 1260,960 1185,900 1152,830
        1150,770 1165,740 1145,700"""), 2)
    m = np.zeros(src.shape[:2], np.uint8)
    cv2.fillPoly(m, [pts], 255)
    m = fur_edge(m, 2, 4).astype(float)
    m *= np.clip((1000 - np.arange(m.shape[0])) / 60, 0, 1)[:, None]  # あごの下は胸になじませる
    k = 900 / 1348 * 1.15
    A = np.array([[k, 0, 227 - 1350 * k], [0, k, 268 - 900 * k]])
    size = (base.shape[1], base.shape[0])
    face = cv2.warpAffine(src, A, size, flags=cv2.INTER_AREA).astype(float)
    a = cv2.warpAffine(m.astype(np.uint8), A, size, flags=cv2.INTER_AREA).astype(float) / 255
    body = base[..., 3] / 255 * np.clip((np.arange(size[1]) - 235) / 30, 0, 1)[:, None]
    alpha = a + body * (1 - a)
    rgb = (face * a[..., None] + base[..., :3] * (body * (1 - a))[..., None]) / np.maximum(alpha, 1e-3)[..., None]
    save(rgba(rgb, alpha * 255), CATS / "mocha-yawn.webp")


def label():
    """箱に手書きされた「もかのす」の文字だけを抜き出す。"""
    g = np.array(load("5469"))[1215:1375, 320:710].astype(np.float32)
    ink = cv2.GaussianBlur(g[..., 0], (0, 0), 25) - g[..., 0]  # 青インクは赤成分が暗い
    a = np.clip((ink - 16) / 30, 0, 1) * 255
    area = np.zeros(a.shape, np.uint8)  # まわりの印刷やふちを除く
    cv2.fillPoly(area, [np.array([[22, 30], [140, 30], [250, 40], [372, 52], [372, 100], [345, 142], [322, 138], [322, 120], [22, 120]], np.int32)], 255)
    a[area == 0] = 0
    out = rgba(np.ones_like(g) * np.array([38, 52, 120]), a).rotate(5, resample=Image.BICUBIC)
    save(out, CATS / "box-label.webp")


def mocha():
    side, sit, lie, nap = (np.array(load(n)) for n in ("5469", "7854", "6734", "8634"))
    head("mocha", "8168", """572,370 610,374 660,378 700,380 740,366 800,372 850,382 895,366 940,366 985,380 1015,402
        1035,418 1072,424 1084,450 1086,500 1092,540 1096,590 1098,640 1092,690 1075,735 1040,775 990,805 930,828
        860,836 780,830 710,812 650,780 610,735 585,685 572,620 575,560 590,525 620,502 612,470 600,420""",
         [(690, 617, 45, 39), (897, 641, 47, 37)], [(700, 745, -1), (840, 765, 1)], "mocha-grumpy", tone=(0.76, 0.78, 0.82))
    b = flank(side, [(1150, 795, 1185), (1120, 768, 1183), (1080, 742, 1180), (1000, 715, 1165), (850, 698, 1140), (700, 692, 1105),
                     (500, 686, 1065), (400, 696, 1025), (310, 742, 985), (235, 765, 955)])
    save(torso(b, "20,150 70,70 170,40 330,40 520,28 690,30 810,70 875,160 885,270 850,380 770,440 640,475 480,500 300,490 160,440 60,350 20,250", 1), CATS / "mocha-rig-torso.webp")
    save(neck(b, 10, 330, 40, 420), CATS / "mocha-rig-neck.webp")
    ref = b[280:460, 60:260]
    leg = strip(sit, [(735, 1010, 62), (735, 1150, 62), (724, 1300, 60), (720, 1420, 62), (723, 1480, 70), (724, 1528, 70)], 460, 150)
    save(limb(harmonize(recolor(leg, ref, 0.5), b, (130, 250, 330, 470)), 2, 0.42), CATS / "mocha-rig-leg.webp")
    hind = strip(nap, [(640, 930, 125), (520, 965, 105), (410, 990, 82), (320, 1015, 62), (255, 1065, 52), (228, 1118, 42)], 460, 150)
    hind = recolor(hind, np.vstack([b[250:420, 600:800], ref]), 0.6)
    save(limb(harmonize(hind, b, (620, 200, 880, 460)), 7, 0.5), CATS / "mocha-rig-hind.webp")
    t = strip(lie, [(850, 1140, 48), (760, 1122, 52), (600, 1065, 54), (470, 1008, 54), (385, 950, 50), (335, 890, 38)], 520, 130)
    save(tail(recolor(t, b[60:300, 500:800], 0.4), 3), CATS / "mocha-rig-tail.webp")
    yawn()
    label()


def latte():
    walk, stand, stretch, lie = (np.array(load(n)) for n in ("6467", "6468", "4999", "6734"))
    ref = np.vstack([lie[700:780, 1620:1900], lie[800:920, 1620:1900]])  # 毛色の基準
    head("latte", "6734", """1502,493 1530,484 1570,478 1595,476 1620,480 1660,481 1700,480 1722,484 1745,494 1770,499
        1788,506 1782,522 1782,545 1777,568 1788,590 1791,620 1787,650 1775,672 1755,688 1728,704 1700,714 1660,722
        1620,725 1575,720 1535,706 1505,685 1492,655 1488,620 1490,590 1498,570 1510,550 1514,532 1505,522""",
         [(1572, 607, 27, 21), (1681, 621, 29, 21)], [(1562, 675, -1), (1665, 685, 1)], "latte-loaf")
    b = flank(walk, [(1085, 565, 1290), (1000, 480, 1290), (900, 417, 1270), (780, 380, 1262), (650, 377, 1240), (500, 393, 1180),
                     (380, 425, 1130), (260, 475, 1080), (170, 540, 1030), (100, 615, 985)])
    b = recolor(b, ref, 0.7)
    save(torso(b, "20,150 70,75 170,48 330,48 520,40 690,38 800,75 870,160 880,250 845,345 760,395 640,415 480,425 300,430 160,400 60,320 20,240", 1), CATS / "latte-rig-torso.webp")
    save(neck(b, 10, 330, 50, 380), CATS / "latte-rig-neck.webp")
    leg = strip(stand, [(985, 1110, 92), (1005, 1230, 82), (1040, 1320, 70), (1085, 1385, 54), (1125, 1400, 46), (1175, 1408, 32)], 460, 150)
    save(limb(harmonize(recolor(leg, ref, 0.8), b, (130, 200, 330, 420)), 2, 0.42), CATS / "latte-rig-leg.webp")
    hind = strip(stand, [(470, 1160, 200), (500, 1300, 180), (565, 1440, 120), (608, 1560, 82), (640, 1655, 84), (665, 1728, 70)], 460, 150)
    save(limb(harmonize(recolor(hind, ref, 0.8), b, (620, 150, 880, 420)), 7, 0.5), CATS / "latte-rig-hind.webp")
    t = strip(stretch, [(960, 1325, 56), (1080, 1385, 66), (1190, 1415, 62), (1290, 1440, 48), (1345, 1452, 32)], 520, 130)
    save(tail(recolor(t, ref, 0.6), 3), CATS / "latte-rig-tail.webp")


if __name__ == "__main__":
    mocha()
    latte()

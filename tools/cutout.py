"""plan/ の写真から猫の切り抜き・顔・アルバム用画像を作る。

  pip install pillow numpy opencv-python-headless
  python tools/cutout.py [切り抜き名 ...]   # 省略すると全部

手で取ったおおまかな輪郭を GrabCut で毛の境目に合わせる。すべて手元で処理する。
画素だけを新しい画像に写して保存するので、EXIF/GPS は残らない。
"""
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parent.parent
SRC, CATS, ALBUM = ROOT / "plan", ROOT / "assets/cats", ROOT / "assets/album"
LONG = 2212  # 輪郭の座標は、向き補正後に長辺をこの大きさにした画像上のもの
SIZE = 900

# 名前: (写真番号, 輪郭の倍率, 輪郭 "x,y x,y ...")
OUTLINES = {
    "latte-sit": ("6732", 1, """602,785 640,768 700,760 740,742 800,738 850,735 900,750 925,765 935,790 960,812 1000,825
        1060,855 1110,870 1200,895 1290,935 1370,1000 1430,1070 1480,1160 1505,1230 1520,1320 1520,1400 1530,1450
        1560,1480 1565,1530 1545,1590 1500,1640 1450,1635 1330,1655 1230,1665 1190,1640 1140,1600 1090,1580 1010,1572
        960,1560 948,1520 955,1500 945,1465 900,1470 870,1455 848,1425 855,1405 900,1390 908,1330 905,1270 890,1245
        880,1210 850,1190 820,1140 790,1090 760,1040 720,1035 690,1010 660,975 635,930 623,885 630,840 645,825
        640,815 615,810"""),
    # 寝ているモカは、下のスツールごと切り抜く
    "mocha-sleep": ("8634", 1, """0,980 60,940 150,900 230,860 330,800 450,745 560,720 700,690 850,668 1000,655
        1060,650 1150,668 1250,685 1380,700 1480,722 1560,722 1600,735 1620,700 1650,712 1690,745 1750,770 1800,800
        1835,850 1870,890 1960,905 2040,945 2110,1020 2165,1110 2195,1250 2200,1400 2190,1600 2150,1750 2050,1890
        1900,1990 1700,2060 1500,2100 600,2100 400,2050 250,1950 130,1800 70,1620 50,1450 45,1250 40,1200 0,1200"""),
    "mocha-loaf": ("6734", 1, """88,985 100,960 130,950 180,960 240,935 300,915 310,880 345,873 380,890 450,885 520,870
        560,840 565,790 575,700 568,620 565,560 575,520 562,490 575,480 640,478 700,472 780,475 840,480 845,510
        850,550 870,580 880,630 950,660 1020,690 1090,740 1140,800 1160,860 1162,930 1150,990 1118,1036 1060,1082
        985,1122 945,1165 900,1195 820,1195 700,1185 580,1155 480,1130 400,1095 370,1065 330,1065 250,1060 150,1050
        110,1030"""),
    "latte-loaf": ("6734", 1, """1182,920 1182,870 1195,850 1230,860 1300,870 1370,860 1420,830 1470,780 1490,730
        1492,660 1490,600 1505,560 1500,490 1560,478 1650,480 1720,490 1790,500 1785,550 1800,590 1795,650 1850,650
        1930,655 2000,690 2060,740 2090,800 2110,880 2120,950 2135,1005 2110,1050 2040,1070 1950,1085 1860,1100
        1750,1125 1620,1120 1500,1115 1350,1095 1240,1080 1185,1050 1178,1000 1180,950"""),
    "latte-beg": ("6580", 1, """505,680 530,665 570,660 605,670 620,640 640,600 680,540 740,490 800,455 870,435 960,415
        1010,408 1060,410 1115,425 1135,395 1180,370 1212,355 1222,420 1235,500 1245,560 1280,620 1298,680 1292,750
        1295,800 1297,830 1330,840 1400,870 1455,890 1455,910 1400,940 1340,955 1270,950 1220,915 1180,960 1100,1000
        1010,1015 950,1040 870,1062 800,1050 740,1020 700,985 650,990 625,965 600,978 560,970 528,940 525,900 560,870
        600,855 625,830 610,790 580,775 540,760 515,720"""),
    "mocha-beg": ("6580", 1, """570,1310 590,1290 630,1290 660,1310 665,1340 740,1342 800,1330 870,1335 940,1360
        1010,1400 1060,1450 1090,1500 1130,1500 1200,1502 1190,1540 1165,1600 1170,1650 1175,1750 1165,1820 1150,1870
        1105,1885 1105,1960 1095,2000 1120,2040 1155,2090 1165,2130 1140,2158 1100,2145 1050,2110 1010,2060 1000,2000
        980,1970 900,1975 800,1950 700,1910 620,1850 570,1790 535,1720 520,1680 495,1670 482,1630 500,1600 530,1590
        545,1560 520,1540 490,1540 460,1520 440,1495 455,1465 500,1445 560,1450 580,1400 600,1370 590,1350"""),
    "latte-belly": ("4999", 1, """955,380 990,370 1025,385 1025,410 1000,450 970,490 950,530 980,550 1040,545 1080,575
        1090,595 1150,585 1155,610 1125,660 1105,690 1095,720 1090,760 1085,805 1060,810 1030,790 990,800 930,795
        900,830 860,880 870,920 870,1000 860,1050 900,1120 915,1190 925,1240 1000,1270 1100,1310 1200,1340 1300,1380
        1360,1430 1355,1480 1310,1498 1200,1490 1080,1480 1000,1450 935,1420 935,1480 960,1560 1010,1600 1080,1630
        1120,1680 1115,1740 1070,1765 1010,1745 950,1700 880,1640 820,1590 780,1520 760,1450 740,1400 640,1395
        600,1430 545,1500 530,1560 490,1600 470,1680 450,1800 430,1900 400,1980 360,2060 300,2075 250,2055 250,2010
        290,1920 300,1830 300,1700 310,1500 320,1300 325,1200 325,1050 335,950 360,850 400,730 450,640 520,580
        620,540 700,500 760,480 870,460 930,440"""),
    "mocha-sit": ("7854", LONG / 1479, """280,152 300,232 284,290 290,350 305,390 292,440 292,540 262,590 235,700
        222,800 235,890 280,945 278,1000 312,1030 360,1034 412,1010 420,990 438,990 445,1025 485,1034 528,1022
        560,1010 575,975 610,985 632,975 640,890 665,850 700,850 718,825 705,785 660,745 650,650 625,570 595,500
        585,410 600,340 598,270 572,225 580,132 540,140 495,165 430,160 355,170 320,155"""),
    "mocha-perch": ("8180", 1, """1155,340 1250,240 1255,200 1330,130 1450,85 1600,75 1720,110 1800,180 1825,260
        1870,380 1880,500 1850,600 1790,680 1735,690 1700,790 1620,890 1540,940 1440,970 1370,1010 1320,1080
        1270,1150 1280,1250 1300,1450 1285,1560 1240,1640 1230,1659 1020,1659 985,1590 1000,1480 1030,1350
        1010,1250 960,1130 930,1060 850,1070 750,1030 650,1010 520,990 470,900 465,780 450,650 455,520 480,420
        580,340 750,260 850,215 1000,225 1100,265 1180,290"""),
    "mocha-belly": ("8166", 1, """75,165 110,110 220,65 340,80 470,125 560,130 500,70 460,0 630,0 700,50 765,110
        900,90 1030,100 1120,165 1200,270 1240,360 1370,450 1500,560 1590,700 1635,870 1635,1020 1600,1180
        1590,1370 1520,1500 1400,1590 1310,1630 1285,1720 1240,1810 1220,1850 1275,1925 1170,1920 1100,1950
        980,1990 870,1995 750,2050 735,1900 700,1840 650,1740 640,1610 700,1510 690,1400 690,1280 650,1190
        560,1140 470,1100 340,1040 230,970 180,900 190,840 260,835 360,910 480,950 560,930 590,900 560,800
        480,720 400,630 250,620 130,640 70,600 90,540 170,505 300,480 430,445 520,480 640,400 600,370 450,290
        250,235 100,210"""),
    "mocha-grumpy": ("8168", 1, """570,368 640,375 715,395 800,365 870,370 930,355 1000,375 1085,430 1090,520
        1110,620 1110,690 1130,750 1200,770 1290,840 1350,920 1400,1020 1450,1100 1490,1200 1495,1300 1470,1400
        1430,1500 1380,1600 1360,1659 0,1659 0,1500 50,1480 0,1430 0,1245 100,1290 210,1350 220,1330 330,1240
        410,1150 510,1040 545,960 590,870 585,770 570,650 580,520 625,480 585,420"""),
    "latte-curl": ("7840", 1, """320,380 380,320 450,290 490,240 560,200 700,180 850,200 950,240 1080,310 1180,410
        1270,490 1330,590 1345,700 1350,850 1340,1000 1290,1120 1230,1210 1180,1300 1130,1370 1060,1460 1000,1510
        985,1590 935,1640 930,1735 860,1715 790,1690 680,1680 620,1650 560,1660 510,1630 530,1590 520,1530
        560,1460 580,1400 575,1310 640,1250 560,1215 530,1130 480,1040 420,940 375,850 360,740 335,615 290,590
        260,520 275,460 310,420"""),
}
# 写真の端で切れている体を丸く整える線(切り抜き後、長辺900の座標)
TRIMS = {  # 残したい側は、角が丸まっても欠けないよう画像の外まで広げてある
    "mocha-grumpy": "1200,-300 -300,-300 -300,500 40,545 12,580 5,630 10,690 20,740 20,1000 1200,1000",
}
# 上から撮った写真などを回す(反時計回りの角度)
TURNS = {"mocha-belly": -90, "latte-curl": -90, "latte-belly": 90, "latte-beg": 90, "mocha-beg": 90}
# 撮影時の明るさの差をそろえる(赤, 緑, 青のガンマ。1より小さいと明るい)
TONES = {"latte-sit": (0.7, 0.66, 0.62), "latte-curl": (0.95, 0.9, 0.82), "mocha-perch": (0.84, 0.82, 0.82)}
# 織り目のある背景に GrabCut が引きずられる写真。手で取った輪郭をそのまま使う
ROUGH = {"latte-beg", "mocha-beg"}
# 閉じ目: 目ごとに (中心x, 中心y, 半径x, 半径y)。最後の値は口の方向(1=下, -1=上)
EYES = {
    "mocha-sit": ([(558, 401, 40, 40), (739, 392, 41, 41)], 1),
    "mocha-perch": ([(1348, 555, 60, 44), (1602, 535, 64, 46)], 1),
    "mocha-belly": ([(835, 1800, 52, 52), (1060, 1752, 56, 52)], -1),
    "mocha-loaf": ([(651, 604, 27, 21), (766, 603, 27, 21)], 1),
    "mocha-beg": ([(967, 1590, 46, 37), (921, 1772, 46, 36)], 1),
    "latte-sit": ([(701, 926, 31, 27), (826, 927, 32, 27)], 1),
    "latte-loaf": ([(1572, 608, 27, 22), (1681, 620, 28, 22)], 1),
    "latte-beg": ([(1003, 557, 46, 36), (1038, 750, 46, 38)], 1),
    "latte-curl": ([(582, 1553, 30, 22), (752, 1583, 46, 30)], -1),
}
# 正方形の顔写真: (写真番号, 左, 上, 一辺)
FACES = {
    "mocha-face": ("7854", 380, 180, 560), "latte-face": ("8633", 300, 300, 900),
    "mocha-close": ("8625", 480, 0, 1500), "latte-close": ("8604", 80, 0, 1560),
}
ALBUMS = ["4999", "5468", "6120", "6580", "6732", "6734", "7840", "7854", "8166", "8168", "8180", "8604", "8625", "8633", "8634"]


def load(num, size=LONG):
    im = ImageOps.exif_transpose(Image.open(SRC / f"IMG_{num}.jpeg")).convert("RGB")
    k = size / max(im.size)
    return im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)


def save(im, path, quality=86):
    out = Image.new(im.mode, im.size)
    out.paste(im)
    out.save(path, quality=quality)


def kernel(n):
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * n + 1, 2 * n + 1))


def smooth(pts, times=3):
    """角を丸めた多角形にする(Chaikin)。"""
    p = np.array(pts, float)
    for _ in range(times):
        q = np.roll(p, -1, axis=0)
        p = np.stack([p * 0.75 + q * 0.25, p * 0.25 + q * 0.75], 1).reshape(-1, 2)
    return p.astype(np.int32)


def parse(text, scale=1):
    return [[float(v) * scale for v in p.split(",")] for p in text.split()]


def close_eyes(rgb, eyes, mouth, tilt=None):
    """目を周りの毛で埋め、閉じた目の線を描く。"""
    if tilt is None:
        (ax, ay, *_), (bx, by, *_) = eyes
        tilt = np.arctan2(by - ay, bx - ax)
    out = rgb.copy()
    rng = np.random.default_rng(1)
    for x, y, rx, ry in eyes:
        r = int(max(rx, ry) * 2)
        y0, x0 = max(0, y - r), max(0, x - r)
        part = out[y0:y + r, x0:x + r]
        hole = np.zeros(part.shape[:2], np.uint8)
        c = (x - x0, y - y0)
        cv2.ellipse(hole, c, (int(rx * 1.22), int(ry * 1.28)), np.degrees(tilt), 0, 360, 255, -1)
        fill = cv2.inpaint(part, hole, 5, cv2.INPAINT_TELEA).astype(float)
        fill = cv2.GaussianBlur(fill, (0, 0), 4)
        grain = cv2.GaussianBlur(rng.normal(0, 1, part.shape[:2]), (0, 0), sigmaX=1.0, sigmaY=3.5)
        fill += (grain / grain.std() * 5)[..., None]
        soft = cv2.GaussianBlur(hole, (0, 0), 3)[..., None] / 255.0
        t = np.linspace(-1, 1, 40)
        u, v = t * rx, mouth * (1 - t * t) * ry * 0.42
        line = np.stack([c[0] + u * np.cos(tilt) - v * np.sin(tilt), c[1] + u * np.sin(tilt) + v * np.cos(tilt)], 1)
        ink = np.zeros(part.shape[:2], np.uint8)
        cv2.polylines(ink, [line.astype(np.int32)], False, 255, max(3, int(rx * 0.13)), cv2.LINE_AA)
        ink = cv2.GaussianBlur(ink, (0, 0), 1.3)[..., None] / 255.0 * 0.85
        new = part * (1 - soft) + fill * soft
        new = new * (1 - ink) + np.array([88, 56, 44]) * ink
        out[y0:y + r, x0:x + r] = np.clip(new, 0, 255).astype(np.uint8)
    return out


def recolor(src, ref, amount=1.0):
    """src の色合いを ref の色合い(Lab の平均とばらつき)に寄せる。"""
    a = cv2.cvtColor(src.astype(np.uint8), cv2.COLOR_RGB2LAB).astype(float)
    b = cv2.cvtColor(ref.astype(np.uint8), cv2.COLOR_RGB2LAB).astype(float).reshape(-1, 3)
    m, d = a.reshape(-1, 3).mean(0), a.reshape(-1, 3).std(0) + 1e-3
    out = (a - m) * np.clip(b.std(0) / d, 0.6, 1.4) + b.mean(0)
    out = np.clip(a + (out - a) * amount, 0, 255).astype(np.uint8)
    return cv2.cvtColor(out, cv2.COLOR_LAB2RGB)


def album(num):
    im = load(num, 1100)
    if num == "6580":  # 横倒しに保存されている
        im = im.rotate(90, expand=True)
    if num == "8634":  # 右上の机の書類をぼかす
        w, h = im.size
        box = (int(w * 0.85), 0, w, int(h * 0.33))
        im.paste(im.crop(box).filter(ImageFilter.GaussianBlur(16)), box)
    return im


def cut(name, num, scale, text):
    cv2.setNumThreads(1)
    rgb = np.array(load(num))
    h, w = rgb.shape[:2]
    small = cv2.resize(rgb, (w // 2, h // 2), interpolation=cv2.INTER_AREA)  # 輪郭は半分の大きさで求める
    poly = np.zeros(small.shape[:2], np.uint8)
    cv2.fillPoly(poly, [np.array(parse(text, scale / 2), np.int32)], 255)
    # 画像の端は「外側」ではないので、広げてから縮める
    pad = cv2.copyMakeBorder(poly, 30, 30, 30, 30, cv2.BORDER_REPLICATE)
    inner = cv2.erode(pad, kernel(11))[30:-30, 30:-30]
    outer = cv2.dilate(pad, kernel(8))[30:-30, 30:-30]
    gc = np.full(poly.shape, cv2.GC_PR_BGD, np.uint8)
    gc[poly > 0] = cv2.GC_PR_FGD
    gc[outer == 0] = cv2.GC_BGD
    gc[inner > 0] = cv2.GC_FGD
    cv2.grabCut(cv2.cvtColor(small, cv2.COLOR_RGB2BGR), gc, None, np.zeros((1, 65)), np.zeros((1, 65)), 4, cv2.GC_INIT_WITH_MASK)
    m = np.isin(gc, (cv2.GC_FGD, cv2.GC_PR_FGD)).astype(np.uint8) * 255
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, kernel(3))
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, kernel(5))
    if name in ROUGH:
        m = np.zeros_like(poly)
        cv2.fillPoly(m, [smooth(parse(text, scale / 2), 2)], 255)
        m = cv2.erode(m, kernel(3))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(m)
    m = np.where(lab == 1 + stats[1:, cv2.CC_STAT_AREA].argmax(), 255, 0).astype(np.uint8)
    m = cv2.GaussianBlur(cv2.resize(m, (w, h), interpolation=cv2.INTER_LINEAR), (0, 0), 5)
    alpha = np.clip((m.astype(float) - 115) * 255 / 120, 0, 255).astype(np.uint8)  # 少し内側に寄せる
    box = Image.fromarray(alpha).getbbox()

    if name in TONES:
        rgb = (255 * (rgb / 255.0) ** np.array(TONES[name])).astype(np.uint8)
    variants = {"": rgb}
    if name in EYES:
        variants["-closed"] = close_eyes(rgb, *EYES[name])
    for suffix, pixels in variants.items():
        out = Image.fromarray(np.dstack([pixels, alpha]), "RGBA").crop(box)
        k = SIZE / max(out.size)
        out = out.resize((round(out.width * k), round(out.height * k)), Image.LANCZOS)
        if name in TRIMS:
            t = np.zeros((out.height + 40, out.width + 40), np.uint8)
            cv2.fillPoly(t, [smooth(parse(TRIMS[name])) + 20], 255)
            t = cv2.GaussianBlur(t, (0, 0), 2.5)[20:-20, 20:-20]
            a = np.minimum(np.array(out.getchannel("A")), t)
            out.putalpha(Image.fromarray(a))
        if name in TURNS:
            out = out.rotate(TURNS[name], expand=True)
        save(out, CATS / f"{name}{suffix}.webp")
    print(name, out.size, flush=True)


if __name__ == "__main__":
    CATS.mkdir(parents=True, exist_ok=True)
    ALBUM.mkdir(parents=True, exist_ok=True)
    names = sys.argv[1:] or list(OUTLINES)
    with ProcessPoolExecutor(2) as pool:
        list(pool.map(cut, names, *zip(*(OUTLINES[n] for n in names))))
    if sys.argv[1:]:
        sys.exit()
    for name, (num, x, y, side) in FACES.items():
        save(load(num).crop((x, y, x + side, y + side)).resize((320, 320), Image.LANCZOS), CATS / f"{name}.webp")
    for num in ALBUMS:
        save(album(num), ALBUM / f"{num}.webp", 80)

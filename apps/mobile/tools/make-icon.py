#!/usr/bin/env python3
"""다음두끼 앱 아이콘 생성.

딥 그린 바탕에 한글 '두'와 두 개의 밥그릇(다음 두 끼니) 모티프.
GitHub 연동이 바이너리 파일 푸시를 지원하지 않아 PNG는 레포에 넣지 못하고,
이 스크립트로 로컬에서 생성한다:  python3 apps/mobile/tools/make-icon.py
필요: Pillow, 한글 글리프가 있는 폰트(Noto Serif CJK 등).
"""
import os

from PIL import Image, ImageDraw, ImageFont

S = 1024
BG = (250, 247, 242)
GREEN = (49, 92, 70)
CREAM = (250, 247, 242)
ORANGE = (199, 91, 43)

FONT_CANDIDATES = [
    "/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc",
    "/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc",
    "/System/Library/Fonts/AppleSDGothicNeo.ttc",
    "C:/Windows/Fonts/malgunbd.ttf",
]


def load_font(size):
    for path in FONT_CANDIDATES:
        if not os.path.exists(path):
            continue
        for index in range(6):
            try:
                font = ImageFont.truetype(path, size, index=index)
            except Exception:
                break
            if font.getmask("두").getbbox():
                return font
    raise SystemExit("한글 폰트를 찾지 못했어요. FONT_CANDIDATES에 폰트 경로를 추가해 주세요.")


def draw_icon(path, transparent=False):
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0) if transparent else BG + (255,))
    d = ImageDraw.Draw(img)
    if transparent:
        d.ellipse([112, 112, S - 112, S - 112], fill=GREEN)
    else:
        d.rounded_rectangle([64, 64, S - 64, S - 64], radius=200, fill=GREEN)
    font = load_font(430)
    bbox = d.textbbox((0, 0), "두", font=font)
    w, h = bbox[2] - bbox[0], bbox[3] - bbox[1]
    d.text(((S - w) / 2 - bbox[0], 300 - bbox[1]), "두", font=font, fill=CREAM)
    # 두 개의 밥그릇 = 다음 두 끼니
    for i, cx in enumerate([392, 632]):
        color = ORANGE if i == 1 else CREAM
        d.arc([cx - 110, 640, cx + 110, 800], start=15, end=165, fill=color, width=34)
        d.line([cx - 110, 720, cx + 110, 720], fill=color, width=30)
    img.save(path)
    print(path)


def main():
    base = os.path.join(os.path.dirname(__file__), "..", "assets") + os.sep
    os.makedirs(base, exist_ok=True)
    draw_icon(base + "icon.png")
    draw_icon(base + "adaptive-icon.png", transparent=True)
    icon = Image.open(base + "icon.png")
    icon.resize((64, 64)).save(base + "favicon.png")
    splash = Image.new("RGBA", (1024, 1024), BG + (255,))
    splash.alpha_composite(icon.resize((512, 512)), (256, 256))
    splash.save(base + "splash-icon.png")
    print("완료")


if __name__ == "__main__":
    main()

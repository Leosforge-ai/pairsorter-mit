from PIL import Image, ImageDraw, ImageChops, ImageFilter
from pathlib import Path
import argparse
import json
import random

parser = argparse.ArgumentParser(description="Generate labeled synthetic sock scenes.")
parser.add_argument("output", type=Path)
root = parser.parse_args().output
root.mkdir(parents=True, exist_ok=True)
W = H = 640
template = [
    (10, 9),
    (73, 4),
    (77, 24),
    (76, 78),
    (82, 96),
    (111, 114),
    (133, 134),
    (136, 150),
    (129, 169),
    (107, 177),
    (76, 171),
    (31, 159),
    (15, 155),
    (4, 137),
    (8, 86),
]
scenes = {
    "negative-desk": [],
    "negative-laundry": [],
    "single-dim": [(310, 212, "slate-stripe", -33, None)],
    "similar-neutrals": [
        (49, 164, "slate-stripe", -23, "A"),
        (250, 320, "slate-solid", 21, None),
        (424, 109, "charcoal-stripe", 28, None),
        (411, 423, "slate-stripe", 5, "A"),
    ],
    "clutter-color": [
        (73, 90, "teal-dot", 15, "A"),
        (203, 365, "amber-stripe", -22, "B"),
        (420, 369, "teal-dot", -9, "A"),
        (395, 71, "amber-stripe", 26, "B"),
        (238, 197, "teal-solid", -10, None),
    ],
    "occluded-stack": [
        (91, 180, "maroon-dot", 7, "A"),
        (139, 211, "purple-solid", -15, None),
        (340, 381, "maroon-dot", -27, "A"),
        (376, 103, "purple-stripe", 22, None),
    ],
    "split-light": [
        (67, 139, "charcoal-solid", -19, "A"),
        (406, 406, "charcoal-solid", 18, "A"),
        (400, 110, "slate-solid", 22, None),
        (117, 429, "teal-dot", -13, None),
    ],
}
colors = {
    "slate": "#525e74",
    "charcoal": "#464d59",
    "teal": "#416f74",
    "amber": "#ac7044",
    "maroon": "#853c54",
    "purple": "#62536e",
}


def distractors(im, mode):
    d = ImageDraw.Draw(im)
    if mode == "negative-desk":
        d.rounded_rectangle(
            (62, 78, 228, 263), 12, fill="#536e88", outline="#303943", width=6
        )
        d.rectangle((89, 116, 200, 140), fill="#e1ddc2")
        d.ellipse((379, 89, 538, 251), fill="#a76b3d")
        d.ellipse((402, 112, 515, 228), fill="#5e3827")
        d.line(
            (193, 417, 329, 301, 447, 415, 340, 515),
            fill="#262a2b",
            width=13,
            joint="curve",
        )
        d.rounded_rectangle((95, 431, 211, 516), 15, fill="#a54943")
    elif mode == "negative-laundry":
        d.rounded_rectangle(
            (105, 76, 290, 305), 21, fill="#64787c", outline="#3c565a", width=5
        )
        for y in range(108, 284, 25):
            d.line((122, y, 270, y + 7), fill="#8b9b9f", width=4)
        d.rounded_rectangle((357, 324, 538, 491), 16, fill="#a84f4f")
        d.rectangle((379, 379, 520, 454), fill="#e5c992")
        d.ellipse((405, 221, 485, 363), fill="#362629")
        d.polygon(
            [(73, 473), (214, 422), (255, 468), (163, 533), (80, 540)], fill="#4e5e5e"
        )
    elif mode == "clutter-color":
        d.rounded_rectangle(
            (25, 343, 144, 506), 12, fill="#7d7993", outline="#504d63", width=5
        )
        d.ellipse((466, 260, 558, 351), fill="#be8b84")
        d.line((210, 130, 320, 49, 350, 55), fill="#5b594d", width=12)
        d.rectangle((479, 556, 606, 602), fill="#567770")
    elif mode == "occluded-stack":
        d.rounded_rectangle((198, 111, 290, 175), 10, fill="#7c7261")


truth = {}
for n, (name, socks) in enumerate(scenes.items()):
    rng = random.Random(74141 + n)
    im = Image.new("RGB", (W, H))
    im.putdata(
        [
            (223 + v, 214 + v, 199 + v)
            for v in (rng.randrange(-7, 8) for _ in range(W * H))
        ]
    )
    distractors(im, name)
    masks = []
    for x, y, style, angle, group in socks:
        color, pattern = style.split("-")
        mask = Image.new("L", (155, 187))
        ImageDraw.Draw(mask).polygon(template, fill=255)
        shape = Image.new("RGB", mask.size, colors[color])
        d = ImageDraw.Draw(shape)
        d.rectangle((0, 5, 152, 16), fill="#202632")
        d.ellipse((94, 125, 151, 177), fill="#31313b")
        d.ellipse((-11, 116, 43, 168), fill="#31313b")
        if pattern == "stripe":
            for sy in (28, 44, 60):
                d.rectangle((0, sy, 151, sy + 6), fill="#ebdfbc")
        if pattern == "dot":
            for sy in range(26, 146, 23):
                for sx in range(17, 140, 21):
                    d.ellipse((sx, sy, sx + 7, sy + 7), fill="#ebdfbc")
        rotated = shape.rotate(angle, Image.Resampling.BICUBIC, expand=True)
        mask = mask.rotate(angle, Image.Resampling.NEAREST, expand=True)
        shadow = Image.new("L", (W, H))
        shadow.paste(mask, (x + 8, y + 12))
        im.paste(
            "#4f4540",
            (0, 0, W, H),
            shadow.filter(ImageFilter.GaussianBlur(12)).point(lambda v: v * 0.42),
        )
        im.paste(rotated, (x, y), mask)
        full = Image.new("L", (W, H))
        full.paste(mask, (x, y))
        masks.append((full, group, style))
    if name in ("single-dim", "split-light", "negative-laundry"):
        lighting = Image.new("L", (W, H))
        lighting.putdata(
            [
                (
                    round(85 + 160 * (x / W) ** 1.5)
                    if name == "split-light"
                    else round(
                        (117 if name == "single-dim" else 148)
                        + 76 * ((x + y) / (W + H))
                    )
                )
                for y in range(H)
                for x in range(W)
            ]
        )
        im = ImageChops.multiply(im, Image.merge("RGB", (lighting, lighting, lighting)))
    im.save(root / (name + ".jpg"), quality=92, optimize=True)
    truth[name] = []
    for i, (mask, group, style) in enumerate(masks):
        for above, _, _ in masks[i + 1 :]:
            mask = ImageChops.subtract(mask, above)
        x0, y0, x1, y1 = mask.getbbox()
        truth[name].append(
            dict(
                visibleFraction=round(
                    mask.histogram()[255] / masks[i][0].histogram()[255], 4
                ),
                box_2d=[
                    round(y0 / H * 1000),
                    round(x0 / W * 1000),
                    round(y1 / H * 1000),
                    round(x1 / W * 1000),
                ],
                pair=group,
                style=style,
            )
        )
(root / "labels.json").write_text(json.dumps(truth, indent=2) + "\n")

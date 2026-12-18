from PIL import Image, ImageDraw, ImageChops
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
    (12, 5),
    (75, 5),
    (75, 88),
    (91, 109),
    (121, 128),
    (136, 143),
    (135, 158),
    (123, 170),
    (99, 171),
    (30, 161),
    (15, 155),
    (7, 140),
    (7, 23),
]
scenes = {
    "negative": [],
    "single": [(260, 221, "navy-stripe", -19, None)],
    "two-pairs": [
        (90, 66, "navy-stripe", -17, "A"),
        (385, 75, "navy-stripe", 22, "A"),
        (100, 375, "red-dot", 9, "B"),
        (397, 386, "red-dot", -14, "B"),
    ],
    "similar": [
        (61, 166, "navy-stripe", -13, "A"),
        (252, 314, "navy-solid", 15, None),
        (423, 130, "navy-stripe", 26, "A"),
    ],
    "overlap": [
        (87, 137, "green-stripe", -14, "A"),
        (162, 185, "red-dot", 12, None),
        (369, 326, "green-stripe", -23, "A"),
        (404, 64, "navy-solid", 11, None),
    ],
}
colors = {"navy": "#243867", "red": "#ae4144", "green": "#3e795d"}
truth = {}
for n, (name, socks) in enumerate(scenes.items()):
    rng = random.Random(3107 + n)
    im = Image.new("RGB", (W, H))
    im.putdata(
        [
            (232 + v, 224 + v, 210 + v)
            for v in (rng.randrange(-5, 6) for _ in range(W * H))
        ]
    )
    if name == "negative":
        d = ImageDraw.Draw(im)
        d.rounded_rectangle((63, 112, 237, 226), 18, fill="#648aab")
        d.ellipse((360, 310, 495, 445), fill="#a57345")
        d.rectangle((218, 430, 330, 540), fill="#786690")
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
        im.paste(rotated, (x, y), mask)
        full = Image.new("L", (W, H))
        full.paste(mask, (x, y))
        masks.append((full, group, style))
    im.save(root / (name + ".jpg"), quality=92, optimize=True)
    truth[name] = []
    for i, (mask, group, style) in enumerate(masks):
        for above, _, _ in masks[i + 1 :]:
            mask = ImageChops.subtract(mask, above)
        x0, y0, x1, y1 = mask.getbbox()
        truth[name].append(
            dict(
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

#!/usr/bin/env python3
"""
Render the 4 remaining 16:9 realistic atmospheric game backdrops at 1280x720
using vectorized NumPy optical lighting, volumetric depth, bokeh, and textures,
then encode to WebP via ffmpeg.
"""

from __future__ import annotations

import math
import os
import subprocess
from pathlib import Path
import numpy as np

W, H = 1280, 720
REPO_ROOT = Path(__file__).resolve().parents[1]
BG_DIR = REPO_ROOT / "public" / "assets" / "games" / "backgrounds"


def encode_webp(rgb: np.ndarray, dest: Path) -> None:
    BG_DIR.mkdir(parents=True, exist_ok=True)
    raw = np.clip(rgb, 0.0, 255.0).astype(np.uint8).tobytes()
    proc = subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-loglevel",
            "error",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "-s",
            f"{W}x{H}",
            "-i",
            "-",
            "-c:v",
            "libwebp",
            "-quality",
            "86",
            str(dest),
        ],
        input=raw,
        check=True,
    )
    _ = proc


def read_webp_rgb(src: Path) -> np.ndarray:
    proc = subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-loglevel",
            "error",
            "-i",
            str(src),
            "-vf",
            f"scale={W}:{H}",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "-",
        ],
        capture_output=True,
        check=True,
    )
    arr = np.frombuffer(proc.stdout, dtype=np.uint8)
    return arr.reshape((H, W, 3)).astype(np.float32)


def add_bokeh_circle(
    canvas: np.ndarray,
    xx: np.ndarray,
    yy: np.ndarray,
    cx: float,
    cy: float,
    r: float,
    color: tuple[float, float, float],
    alpha: float,
    ring_boost: float = 0.45,
) -> None:
    x0 = max(0, int(cx - r - 6))
    x1 = min(W, int(cx + r + 7))
    y0 = max(0, int(cy - r - 6))
    y1 = min(H, int(cy + r + 7))
    if x1 <= x0 or y1 <= y0:
        return
    dx = xx[y0:y1, x0:x1] - cx
    dy = yy[y0:y1, x0:x1] - cy
    dist = np.sqrt(dx * dx + dy * dy) / max(1.0, r)
    inside = np.clip(1.0 - np.maximum(0.0, (dist - 0.94) / 0.14), 0.0, 1.0)
    ring = np.exp(-((dist - 0.86) ** 2) / 0.008) * ring_boost
    mask = (inside * (0.58 + ring)) * alpha
    col = np.array(color, dtype=np.float32).reshape((1, 1, 3))
    canvas[y0:y1, x0:x1] += col * mask[:, :, None]


def add_film_grain_and_vignette(canvas: np.ndarray, yy: np.ndarray, xx: np.ndarray, rng: np.random.Generator, strength: float = 0.30) -> np.ndarray:
    nx = (xx - W * 0.5) / (W * 0.52)
    ny = (yy - H * 0.5) / (H * 0.56)
    vig = 1.0 - strength * np.clip(nx * nx + ny * ny, 0.0, 1.5)
    grain = rng.normal(0.0, 2.4, size=(H, W, 1)).astype(np.float32)
    return np.clip(canvas * vig[:, :, None] + grain, 0.0, 255.0)


def build_werewolf_day() -> None:
    night_path = BG_DIR / "werewolf-night.webp"
    src = read_webp_rgb(night_path)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    yn = yy / H
    xn = xx / W

    # Lift shadows and warm up highlights to golden-hour morning
    norm = np.power(np.clip(src / 255.0, 0.0, 1.0), 0.78)
    luma = 0.2126 * norm[:, :, 0] + 0.7152 * norm[:, :, 1] + 0.0722 * norm[:, :, 2]

    # Golden morning palette mapping
    day = np.zeros_like(norm)
    day[:, :, 0] = np.clip(norm[:, :, 0] * 1.32 + luma * 0.28 + 0.06, 0.0, 1.0)
    day[:, :, 1] = np.clip(norm[:, :, 1] * 1.15 + luma * 0.16 + 0.04, 0.0, 1.0)
    day[:, :, 2] = np.clip(norm[:, :, 2] * 0.76 + (1.0 - yn) * 0.14, 0.0, 1.0)

    # Blend warm dawn sky and radiant rising sun on top left/center-left (over moon area ~ x=0.39, y=0.22)
    sun_x, sun_y = 0.395, 0.23
    dx = (xn - sun_x) * (W / H)
    dy = yn - sun_y
    r_sun = np.sqrt(dx * dx + dy * dy)

    # Warm peach-to-blue dawn sky washed over bright sky pixels
    sky_mask = np.clip((0.52 - yn) / 0.45, 0.0, 1.0) * np.clip((luma - 0.12) / 0.45 + 0.35, 0.0, 1.0)
    sky_grad = np.zeros_like(norm)
    sky_grad[:, :, 0] = 0.42 + 0.56 * np.clip(yn / 0.45, 0.0, 1.0)
    sky_grad[:, :, 1] = 0.58 + 0.28 * np.clip(yn / 0.45, 0.0, 1.0)
    sky_grad[:, :, 2] = 0.86 - 0.36 * np.clip(yn / 0.45, 0.0, 1.0)
    day = day * (1.0 - 0.48 * sky_mask[:, :, None]) + sky_grad * (0.48 * sky_mask[:, :, None])

    # Radiant sun glow + crepuscular morning beams
    sun_halo = np.exp(-r_sun * 5.2) * 0.72 + np.exp(-r_sun * 18.0) * 0.55
    angle = np.arctan2(dy, dx)
    rays = np.power(0.5 + 0.5 * np.cos(angle * 7.0 + 0.6), 4.0) * np.exp(-r_sun * 2.1) * 0.24
    dawn_mist = np.exp(-((yn - 0.55) ** 2) / 0.018) * 0.18

    sun_col = np.array([1.0, 0.83, 0.52], dtype=np.float32).reshape((1, 1, 3))
    mist_col = np.array([1.0, 0.90, 0.74], dtype=np.float32).reshape((1, 1, 3))
    day += sun_col * (sun_halo + rays)[:, :, None]
    day = day * (1.0 - dawn_mist[:, :, None]) + mist_col * dawn_mist[:, :, None]

    out = np.clip(day * 255.0, 0.0, 255.0)
    rng = np.random.default_rng(101)
    out = add_film_grain_and_vignette(out, yy, xx, rng, strength=0.16)
    encode_webp(out, BG_DIR / "werewolf-day.webp")


def build_undercover_lounge() -> None:
    rng = np.random.default_rng(202)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    xn = xx / W
    yn = yy / H

    # Deep candlelit mahogany café gradient
    canvas = np.zeros((H, W, 3), dtype=np.float32)
    canvas[:, :, 0] = 24.0 + 28.0 * (1.0 - yn * 0.6)
    canvas[:, :, 1] = 14.0 + 16.0 * (1.0 - yn * 0.6)
    canvas[:, :, 2] = 12.0 + 10.0 * yn

    # Subtle vertical wood paneling in back wall (upper 65%)
    plank = (np.sin(xx * 0.14) * 0.5 + 0.5) ** 2 * 7.0 + np.sin(yy * 0.05 + xx * 0.008) * 2.2
    wall_mask = np.clip((0.68 - yn) / 0.15, 0.0, 1.0)
    canvas[:, :, 0] += plank * wall_mask * 1.1
    canvas[:, :, 1] += plank * wall_mask * 0.65
    canvas[:, :, 2] += plank * wall_mask * 0.40

    # Reflective polished walnut cafe tabletop in lower third
    table_mask = np.clip((yn - 0.66) / 0.04, 0.0, 1.0)
    table_sheen = np.exp(-((xn - 0.5) ** 2) / 0.18) * 28.0
    canvas[:, :, 0] = canvas[:, :, 0] * (1.0 - table_mask * 0.45) + (34.0 + table_sheen) * table_mask * 0.85
    canvas[:, :, 1] = canvas[:, :, 1] * (1.0 - table_mask * 0.45) + (18.0 + table_sheen * 0.55) * table_mask * 0.85
    canvas[:, :, 2] = canvas[:, :, 2] * (1.0 - table_mask * 0.45) + 12.0 * table_mask * 0.85

    # Warm background bokeh clusters
    bokeh_palette = [(245, 175, 88), (228, 128, 65), (255, 208, 130), (195, 92, 72)]
    for _ in range(38):
        cx = float(rng.uniform(40, W - 40))
        cy = float(rng.uniform(70, H * 0.62))
        r = float(rng.uniform(14, 46))
        col = bokeh_palette[int(rng.integers(0, len(bokeh_palette)))]
        add_bokeh_circle(canvas, xx, yy, cx, cy, r, col, alpha=float(rng.uniform(0.06, 0.16)))

    # 3 hanging brass pendant lamps casting volumetric warm cones
    for lx, ly, spread in [(290.0, 165.0, 0.28), (640.0, 135.0, 0.34), (990.0, 172.0, 0.28)]:
        # Dark cord
        cord = (np.abs(xx - lx) < 2.2) & (yy < ly)
        canvas[cord] = np.array([12.0, 8.0, 8.0], dtype=np.float32)

        # Conical light beam below bulb
        dy = np.maximum(0.0, yy - ly)
        dx = xx - lx
        in_cone = (yy >= ly)
        cone_width = 36.0 + dy * spread
        cone = np.where(in_cone, np.exp(-(dx * dx) / (2.0 * cone_width * cone_width)) * np.exp(-dy / 460.0), 0.0)
        canvas[:, :, 0] += cone * 118.0
        canvas[:, :, 1] += cone * 68.0
        canvas[:, :, 2] += cone * 24.0

        # Shade dome silhouette
        shade = ((dx / 56.0) ** 2 + ((yy - (ly - 14.0)) / 30.0) ** 2 < 1.0) & (yy < ly + 4.0)
        canvas[shade] = np.array([22.0, 15.0, 14.0], dtype=np.float32)

        # Warm glowing bulb core
        r_bulb = np.sqrt(dx * dx + (yy - (ly + 10.0)) ** 2)
        bulb = np.exp(-r_bulb / 14.0) * 1.15 + np.exp(-r_bulb / 42.0) * 0.35
        canvas[:, :, 0] += bulb * 255.0
        canvas[:, :, 1] += bulb * 195.0
        canvas[:, :, 2] += bulb * 105.0

    # Warm tabletop candle pools along foreground bottom
    for cx, cy in [(460.0, 560.0), (835.0, 545.0)]:
        r_c = np.sqrt(((xx - cx) * 0.7) ** 2 + (yy - cy) ** 2)
        glow = np.exp(-r_c / 55.0) * 0.42
        flame = np.exp(-np.sqrt((xx - cx) ** 2 + (yy - (cy - 18.0)) ** 2) / 9.0) * 0.95
        canvas[:, :, 0] += glow * 235.0 + flame * 255.0
        canvas[:, :, 1] += glow * 145.0 + flame * 205.0
        canvas[:, :, 2] += glow * 55.0 + flame * 110.0

    out = add_film_grain_and_vignette(canvas, yy, xx, rng, strength=0.34)
    encode_webp(out, BG_DIR / "undercover-lounge.webp")


def build_missions_party() -> None:
    rng = np.random.default_rng(303)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    xn = xx / W
    yn = yy / H

    # Deep romantic berry-plum & midnight indigo interior glow
    canvas = np.zeros((H, W, 3), dtype=np.float32)
    canvas[:, :, 0] = 38.0 + 36.0 * (1.0 - yn) + 28.0 * np.exp(-((xn - 0.5) ** 2) / 0.25)
    canvas[:, :, 1] = 16.0 + 18.0 * (1.0 - yn)
    canvas[:, :, 2] = 44.0 + 26.0 * (1.0 - xn * 0.4)

    # Festive champagne / rose bokeh backdrop
    party_palette = [
        (255, 206, 122),
        (244, 114, 182),
        (251, 146, 60),
        (192, 132, 252),
        (254, 240, 138),
    ]
    for _ in range(62):
        cx = float(rng.uniform(20, W - 20))
        cy = float(rng.uniform(20, H - 60))
        r = float(rng.uniform(12, 54))
        col = party_palette[int(rng.integers(0, len(party_palette)))]
        add_bokeh_circle(canvas, xx, yy, cx, cy, r, col, alpha=float(rng.uniform(0.06, 0.22)))

    # 2 sweeping catenary fairy-light garlands across upper frame
    for sag, y_anchor in [(95.0, 58.0), (135.0, 145.0)]:
        curve_y = y_anchor + sag * 4.0 * xn * (1.0 - xn)
        wire = np.exp(-((yy - curve_y) ** 2) / 2.2)
        canvas[:, :, 0] *= 1.0 - wire * 0.4
        canvas[:, :, 1] *= 1.0 - wire * 0.4
        canvas[:, :, 2] *= 1.0 - wire * 0.4

        for b in range(13):
            bx = (b + 0.5) / 13.0 * W
            by = y_anchor + sag * 4.0 * (bx / W) * (1.0 - bx / W)
            add_bokeh_circle(canvas, xx, yy, bx, by, 26.0, (255, 212, 142), alpha=0.22, ring_boost=0.1)
            r_b = np.sqrt((xx - bx) ** 2 + (yy - by) ** 2)
            core = np.exp(-r_b / 5.5) * 1.15
            canvas[:, :, 0] += core * 255.0
            canvas[:, :, 1] += core * 232.0
            canvas[:, :, 2] += core * 175.0

    # Warm lower lounge rim wash
    warm_floor = np.exp(-((yn - 0.85) ** 2) / 0.05) * np.exp(-((xn - 0.5) ** 2) / 0.35)
    canvas[:, :, 0] += warm_floor * 86.0
    canvas[:, :, 1] += warm_floor * 42.0
    canvas[:, :, 2] += warm_floor * 38.0

    out = add_film_grain_and_vignette(canvas, yy, xx, rng, strength=0.30)
    encode_webp(out, BG_DIR / "missions-party.webp")


def build_trivia_stage() -> None:
    rng = np.random.default_rng(404)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    xn = xx / W
    yn = yy / H

    # Pleated deep plum-crimson velvet theater curtain
    folds = 0.5 + 0.5 * np.sin(xx * 0.048 + np.sin(xx * 0.011) * 1.4)
    velvet_shade = 0.35 + 0.65 * (folds ** 1.35)
    stage_floor_mask = np.clip((yn - 0.78) / 0.03, 0.0, 1.0)

    canvas = np.zeros((H, W, 3), dtype=np.float32)
    canvas[:, :, 0] = (54.0 + 42.0 * (1.0 - yn * 0.5)) * velvet_shade
    canvas[:, :, 1] = (14.0 + 14.0 * (1.0 - yn * 0.5)) * velvet_shade
    canvas[:, :, 2] = (46.0 + 28.0 * (1.0 - yn * 0.5)) * velvet_shade

    # Polished dark mahogany stage floor at bottom 22%
    canvas[:, :, 0] = canvas[:, :, 0] * (1.0 - stage_floor_mask) + 34.0 * stage_floor_mask
    canvas[:, :, 1] = canvas[:, :, 1] * (1.0 - stage_floor_mask) + 20.0 * stage_floor_mask
    canvas[:, :, 2] = canvas[:, :, 2] * (1.0 - stage_floor_mask) + 24.0 * stage_floor_mask

    # Two crossing volumetric golden stage spotlight cones from top-left and top-right toward center stage
    for sx in (0.24, 0.76):
        tx = 0.5
        t = np.clip(yn / 0.88, 0.0, 1.0)
        beam_center = sx + (tx - sx) * t
        beam_half_w = 0.04 + 0.14 * t
        beam = np.exp(-((xn - beam_center) / beam_half_w) ** 2) * (1.0 - 0.45 * t) * np.clip(1.0 - stage_floor_mask * 0.55, 0.0, 1.0)
        canvas[:, :, 0] += beam * 128.0
        canvas[:, :, 1] += beam * 92.0
        canvas[:, :, 2] += beam * 36.0

    # Stage floor warm spotlight pool
    pool = np.exp(-((xn - 0.5) ** 2) / 0.032 - ((yn - 0.86) ** 2) / 0.008) * stage_floor_mask
    canvas[:, :, 0] += pool * 155.0
    canvas[:, :, 1] += pool * 112.0
    canvas[:, :, 2] += pool * 46.0

    # Atmospheric dust motes & golden sparkles inside spotlight
    for _ in range(44):
        cx = float(rng.uniform(W * 0.25, W * 0.75))
        cy = float(rng.uniform(40, H * 0.82))
        r = float(rng.uniform(4, 16))
        add_bokeh_circle(canvas, xx, yy, cx, cy, r, (255, 224, 150), alpha=float(rng.uniform(0.08, 0.22)))

    # Soft out-of-focus warm stage rim lights at curtain hem
    for fx, fy, fr in [(220.0, H * 0.77, 18.0), (1060.0, H * 0.77, 18.0), (420.0, H * 0.78, 13.0), (860.0, H * 0.78, 13.0)]:
        add_bokeh_circle(canvas, xx, yy, fx, fy, fr * 2.2, (255, 204, 120), alpha=0.22, ring_boost=0.2)
        glow_pt = np.exp(-np.sqrt((xx - fx) ** 2 + (yy - fy) ** 2) / 14.0) * 0.55
        canvas[:, :, 0] += glow_pt * 255.0
        canvas[:, :, 1] += glow_pt * 198.0
        canvas[:, :, 2] += glow_pt * 112.0

    out = add_film_grain_and_vignette(canvas, yy, xx, rng, strength=0.32)
    encode_webp(out, BG_DIR / "trivia-stage.webp")


def main() -> None:
    print(f"Generating remaining 4 realistic 16:9 game backdrops in {BG_DIR} ...")
    build_werewolf_day()
    build_undercover_lounge()
    build_missions_party()
    build_trivia_stage()
    for name in ("werewolf-night.webp", "werewolf-day.webp", "undercover-lounge.webp", "missions-party.webp", "trivia-stage.webp"):
        p = BG_DIR / name
        size = os.path.getsize(p) if p.exists() else 0
        print(f" - {name}: {size} bytes")


if __name__ == "__main__":
    main()

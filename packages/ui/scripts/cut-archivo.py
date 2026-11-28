"""
Cut Archivo's width axis to the range the site uses, 100-125%, from the installed
@fontsource-variable/archivo files, and record what was cut from what.

Why (2026-10-21): the latin file is 90,104 B and every page asks for it first. Nothing on either app
sets a width under 100% (font-stretch is 100, 105, 110 or 122%), and the narrow half of the axis is
most of the file: latin 90,104 -> 62,596 B. Rendered in Chromium at every weight (400-900) and width
the site uses, 30 of 5.1 million pixels differed, by at most 4 levels of 255.

Only the width axis is cut. Cutting the weight axis to 400-900 saved 2.5 KB and MOVED weights 400 and
500 by up to 139 levels: 400 is not one of the font's masters (100, 600, 900), so the new end is an
approximation. The width default, 100%, is a master, so its cut is exact.

Needs fonttools and brotli (`pip install fonttools brotli`); CI does not run this, it checks the
result (apps/cms/src/archivoCut.test.ts). Run from the repo root after the font package changes:

    python3 packages/ui/scripts/cut-archivo.py

The SAVE TIME IS NOT WRITTEN: fonttools stamps it into the header by default, and two runs of the
same cut then differ byte for byte, so the recorded hashes could never be reproduced.
"""

import hashlib
import json
import pathlib
import re

from fontTools.ttLib import TTFont
from fontTools import subset as fontsubset
from fontTools.varLib import instancer

ROOT = pathlib.Path(__file__).resolve().parents[3]
PACKAGE = ROOT / "apps" / "cms" / "node_modules" / "@fontsource-variable" / "archivo"
OUT = ROOT / "packages" / "ui" / "fonts"
SUBSETS = ("latin", "latin-ext", "vietnamese")
WIDTH = (100, 125)

# THE NO-SWAP HEADLINES' OWN CUTS (look-and-feel audit, 2026-11-28). The guide, legal, family and
# not-found headlines draw "Archivo Optional" (`font-display: optional`), which a browser uses only
# if the file is there by the first paint, and `.display` draws it at exactly one setting: weight
# 860, width 122% (packages/ui/src/base.css). Preloaded, the 62,492 B latin cut still arrived
# after that moment on a slowed connection (1.6 Mbps, 150 ms) on every such page; one fixed
# instance of the same letters is 14,616 B and arrived in time. Laid out in Chromium, WebKit and
# Firefox at 34, 48 and 72px, its lines are within 0.35px of the variable font's over 4,434px
# (the outlines are rounded to whole font units). The Russian headlines' Cyrillic companion, Roboto
# Flex (fonts/OFL-robotoflex.txt; there is no npm package of it here, so it is cut from the
# committed Google Fonts file), the same way: 31,996 -> 6,492 B.
HEADLINE = {"wght": 860, "wdth": 122}
HEADLINE_CUTS = {
    "archivo-latin-860-122": PACKAGE / "files" / "archivo-latin-wdth-normal.woff2",
    "roboto-flex-cyrillic-860-122": OUT / "roboto-flex-cyrillic-wdth-100-125.woff2",
}

# AND TWO SUBSETS FOR THE RUSSIAN PAGES' HEADLINES (same day). Google's Cyrillic files hold no
# space, comma or full stop, so a Russian headline still drew those from the Latin files, and with
# the two Cyrillic files that made four preloads: on slow 4G the fourth missed the first paint on 5
# of 6 Russian page types. Of the 64 Russian pages, the no-swap headlines' only Latin LETTERS were
# "3D" and "AQL", in capitals (`.display` is uppercase); the rest is punctuation and digits. So the
# Russian pages get the same glyphs from two small files (packages/ui/src/cyrillic.css): the
# headline cut's capitals, digits and punctuation, and Instrument Serif italic's punctuation and
# digits (its licence: fonts/OFL-instrument-serif.txt). Subsets only: no outline changes.
SERIF = ROOT / "apps" / "cms" / "node_modules" / "@fontsource" / "instrument-serif"
PUNCTUATION = [0xA0, 0xAB, 0xBB, *range(0x2010, 0x2028), 0x2039, 0x203A]
RUSSIAN_SUBSETS = {
    # U+0020-005F: space, punctuation, digits, A-Z.
    "archivo-latin-860-122-caps": (OUT / "archivo-latin-860-122.woff2", [*range(0x20, 0x60), *PUNCTUATION]),
    # U+0020-0040: space, punctuation, digits.
    "instrument-serif-italic-punctuation": (
        SERIF / "files" / "instrument-serif-latin-400-italic.woff2",
        [*range(0x20, 0x41), *PUNCTUATION],
    ),
}


def sha256(path: pathlib.Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> None:
    version = json.loads((PACKAGE / "package.json").read_text())["version"]
    OUT.mkdir(parents=True, exist_ok=True)
    manifest = {
        "package": "@fontsource-variable/archivo",
        "version": version,
        "wdth": list(WIDTH),
        "files": {},
    }
    for subset in SUBSETS:
        source = PACKAGE / "files" / f"archivo-{subset}-wdth-normal.woff2"
        target = OUT / f"archivo-{subset}-wdth-100-125.woff2"
        font = TTFont(source, recalcTimestamp=False)
        cut = instancer.instantiateVariableFont(font, {"wdth": WIDTH})
        cut.flavor = "woff2"
        cut.recalcTimestamp = False
        cut.save(target)
        manifest["files"][subset] = {
            "source": sha256(source),
            "cut": sha256(target),
            "bytes": [source.stat().st_size, target.stat().st_size],
        }
        print(f"{subset}: {source.stat().st_size} -> {target.stat().st_size} B")
    manifest["headline"] = {"axes": HEADLINE, "files": {}}
    for name, source in HEADLINE_CUTS.items():
        target = OUT / f"{name}.woff2"
        font = TTFont(source, recalcTimestamp=False)
        cut = instancer.instantiateVariableFont(font, HEADLINE)
        cut.flavor = "woff2"
        cut.recalcTimestamp = False
        cut.save(target)
        manifest["headline"]["files"][name] = {
            "source": sha256(source),
            "cut": sha256(target),
            "bytes": [source.stat().st_size, target.stat().st_size],
        }
        print(f"{name}: {source.stat().st_size} -> {target.stat().st_size} B")
    manifest["headline"]["russian"] = {}
    for name, (source, unicodes) in RUSSIAN_SUBSETS.items():
        target = OUT / f"{name}.woff2"
        font = TTFont(source, recalcTimestamp=False)
        options = fontsubset.Options()
        options.flavor = "woff2"
        # The browser-default features only (fontTools' default list: kern, liga, calt, locl, mark…): no
        # headline sets `font-feature-settings`, so alternates no headline can reach stay out.
        options.notdef_outline = True
        subsetter = fontsubset.Subsetter(options)
        subsetter.populate(unicodes=unicodes)
        subsetter.subset(font)
        font.recalcTimestamp = False
        font.save(target)
        manifest["headline"]["russian"][name] = {
            "source": sha256(source),
            "cut": sha256(target),
            "bytes": [source.stat().st_size, target.stat().st_size],
        }
        print(f"{name}: {source.stat().st_size} -> {target.stat().st_size} B")
    (OUT / "OFL-instrument-serif.txt").write_text((SERIF / "LICENSE").read_text())
    # Short number lists on one line, as the repo's formatter (Biome) lays them out, so a fresh cut
    # passes `pnpm lint` without a formatting pass.
    text = json.dumps(manifest, indent=2)
    text = re.sub(r"\[\s*(\d+),\s*(\d+)\s*\]", r"[\1, \2]", text)
    (OUT / "archivo.json").write_text(text + "\n")
    (OUT / "OFL.txt").write_text((PACKAGE / "LICENSE").read_text())


if __name__ == "__main__":
    main()

# Makes the static font files the watch face bundles: python3 watch/fonts.py <out folder> [OneUI-variable.ttf]
# Figtree and Lexend are downloaded from Google Fonts (SIL Open Font License). One UI Sans is Samsung's,
# so it is not in this repository: give its variable font file to have it bundled.
import sys, urllib.request, pathlib, io
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
RAW = 'https://raw.githubusercontent.com/google/fonts/main/ofl'
sources = {name: io.BytesIO(urllib.request.urlopen(f'{RAW}/{name}/{name.title()}%5Bwght%5D.ttf').read()) for name in ('figtree', 'lexend')}
if len(sys.argv) > 2: sources['oneui'] = io.BytesIO(pathlib.Path(sys.argv[2]).read_bytes())
for name, data in sources.items():
    for style, weight in (('bold', 600), ('light', 300)):
        data.seek(0)
        instantiateVariableFont(TTFont(data), {'wght': weight}).save(out / f'{name}_{style}.ttf')

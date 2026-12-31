"""Bundle the approved Android Feed glyph without changing its glass button."""
import base64
import io
import json
from pathlib import Path
from PIL import Image

base = Path(__file__).resolve().parent
config = json.loads((base.parent / 'hotfixes/android-feed-patch-candidate.json').read_text())
assert config['schema'] == 3
assert config['web']['icons'] == config['ios']['icons'] == {}
assert config['android']['icons'] == {'feed': 'ravn-feed-raven'}
assert set(config['artwork']) == {'ravn-feed-raven'}
payload = config['artwork']['ravn-feed-raven']
assert len(payload) <= 32768
png = base64.b64decode(payload, validate=True)
with Image.open(io.BytesIO(png)) as image:
    assert image.format == 'PNG' and 32 <= image.width == image.height <= 256
    assert getattr(image, 'n_frames', 1) == 1
    image.verify()
css = base / 'www/ui-patch-v3.css'
source = css.read_text()
assert "html[data-ravn-icon-feed=\"custom\"] .vs-nav.rep-dock a[href='#/repbook']>svg" in source
marker = '/* Android packaged Feed glyph — approved artwork only */'
assert marker not in source
# Preserve button shell, dimensions, label, unread badge and event handling.
# The existing validated remote artwork override retains priority.
selector = "html:not([data-ravn-icon-feed='custom']) .vs-nav.rep-dock a[href='#/repbook']>svg"
css.write_text(source + "\n" + marker + "\n" + selector +
    '{background:url("data:image/png;base64,' + payload +
    '") center/contain no-repeat;mask:none;-webkit-mask:none}\n' +
    selector + '>*{visibility:hidden}\n')
print('PASS: Android Feed glyph bundled; remote custom icon override retained')

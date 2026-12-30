"""Stage the immutable approved website 1.0.10 snapshot for this Android-only branch."""
import subprocess, pathlib, re, shutil
base=pathlib.Path(__file__).resolve().parent
repo=base.parent
release="82bf5fcb9f53be0a7d5b2cd306c4697e82ba3287"
web=base/'www'
if web.exists(): shutil.rmtree(web)
web.mkdir()
paths=subprocess.check_output(['git','-C',str(repo),'ls-tree','-r','--name-only','-z',release]).decode().split('\0')
count=0
for name in paths:
    if not (name == 'ui-patch-v3.json' or name.startswith(('assets/','vendor/')) or ('/' not in name and re.search(r'\.(html|css|js|png|webmanifest|svg|ico)$',name))): continue
    dst=web/name
    dst.parent.mkdir(parents=True,exist_ok=True)
    dst.write_bytes(subprocess.check_output(['git','-C',str(repo),'show',f'{release}:{name}']))
    count+=1
assert count>=144, count
for name in ['member-billing.js','coach-gym.css','assets/ai-choose.webp','assets/ai-jack.webp','assets/ai-jill.webp','assets/jack-jill-gym.webp']:
    assert (web/name).is_file(),name
assert (web/'release.js').read_text().strip() == 'window.ravnRelease = "1.0.10";'
assert "release.js?v=1.0.10" in (web/'index.html').read_text()
assert 'class="btn home-journal-cta" href="#/journal"' in (web/'app.js').read_text()
assert 'id="verify-email-form"' in (web/'member-entrance.js').read_text()
assert 'grid-template-columns:repeat(2,minmax(0,1fr))' in (web/'repbook.1809c2f0.css').read_text()
assert 'class="rep-tag-fist"' in (web/'vault-social.3ef5f6b6.js').read_text()
assert '#vs-dialog.story-player.rep-tag-viewer' in (web/'repbook.1809c2f0.css').read_text()
assert (web/'ui-patch-v3.js').is_file()
assert (web/'ui-patch-v3.json').is_file()
assert (web/'ui-patch-v3.css').is_file()
assert 'ui-patch-v3.js?v=3' in (web/'index.html').read_text()
print(f'Staged {count} web assets from {release} (1.0.10)')

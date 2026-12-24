"""Package the built Chromium extension for GitHub Releases."""
import json
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parents[1]
dist = root / "dist"
manifest = json.loads((dist / "manifest.json").read_text(encoding="utf-8"))
version = json.loads((root / "package.json").read_text(encoding="utf-8"))["version"]
tag = f"v{version}"
if manifest["version"] != version or sys.argv[1:] not in ([], [tag]):
    sys.exit(f"Expected tag {tag} and matching package and extension versions.")

files = {path.relative_to(dist).as_posix(): path for path in dist.rglob("*") if path.is_file()}
required = {"manifest.json", "gallery.html", "gallery.js", manifest["background"]["service_worker"]}
required.update(manifest["icons"].values())
required.update(manifest["action"]["default_icon"].values())
for content_script in manifest["content_scripts"]:
    required.update(content_script["js"])
if missing := required.difference(files):
    sys.exit(f"Missing release files: {sorted(missing)}")

for library, license_name in (("mediabunny", "LICENSE"), ("gifenc", "LICENSE.md"), ("react", "LICENSE"), ("react-dom", "LICENSE"), ("scheduler", "LICENSE")):
    files[f"licenses/{library}.txt"] = root / "node_modules" / library / license_name

output = root / "release" / f"x-media-library-{tag}.zip"
output.parent.mkdir(exist_ok=True)
temporary = output.with_suffix(".tmp")
try:
    with ZipFile(temporary, "w", compression=ZIP_DEFLATED) as archive:
        for name, path in sorted(files.items()):
            archive.write(path, name)
    with ZipFile(temporary) as archive:
        if archive.testzip() or set(archive.namelist()) != set(files):
            sys.exit("Release ZIP verification failed.")
    temporary.replace(output)
finally:
    temporary.unlink(missing_ok=True)
print(f"Created {output}")

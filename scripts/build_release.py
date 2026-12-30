#!/usr/bin/env python3
"""Build reproducible source archives for Ember RPG releases."""
from __future__ import annotations

import argparse
import gzip
import hashlib
import re
import stat
import tarfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_FILES = [
    "README.md", "CHANGELOG.md", "CONTRIBUTING.md", "SECURITY.md", "LICENSE",
    "app.py", "context_builder.py", "database.py", "providers.py", "security.py", "google_translate.py", "run.py",
    "requirements.txt", "requirements-dev.txt", "pyproject.toml", "pyrightconfig.json",
    ".gitignore", ".gitattributes", "start_windows.bat", "start_linux.sh",
]
DEFAULT_DIRS = ["static", "presets", "docs", "tests", "scripts", ".github"]


def project_version() -> str:
    source = (ROOT / "app.py").read_text(encoding="utf-8")
    match = re.search(r'^VERSION\s*=\s*["\']([^"\']+)["\']', source, re.MULTILINE)
    if not match:
        raise SystemExit("Could not find VERSION in app.py")
    return match.group(1)


def collect_files() -> list[Path]:
    # Include every root-level runtime module automatically. A hand-maintained
    # list silently omitted advanced_features.py from v0.7.0 archives.
    files = [ROOT / name for name in DEFAULT_FILES]
    files.extend(ROOT.glob("*.py"))
    excluded_parts = {"__pycache__", ".pytest_cache", ".mypy_cache", ".ruff_cache"}
    for directory in DEFAULT_DIRS:
        files.extend(
            path for path in (ROOT / directory).rglob("*")
            if path.is_file()
            and not any(part in excluded_parts for part in path.parts)
            and path.suffix not in {".pyc", ".pyo"}
        )
    missing = [path.relative_to(ROOT).as_posix() for path in files if not path.is_file()]
    if missing:
        raise SystemExit("Missing release files: " + ", ".join(missing))
    return sorted(set(files), key=lambda path: path.relative_to(ROOT).as_posix())


def digest(path: Path) -> str:
    hasher = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            hasher.update(chunk)
    return hasher.hexdigest()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--version", default=project_version(), help="Release version (must match app.py)")
    parser.add_argument("--output", type=Path, default=ROOT / "dist", help="Output directory")
    args = parser.parse_args()

    version = project_version()
    if args.version != version:
        raise SystemExit(f"Requested version {args.version} does not match app.py ({version})")

    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    files = collect_files()
    root_name = f"EmberRPG-v{version}"
    zip_path = output / f"{root_name}.zip"
    tar_path = output / f"{root_name}.tar.gz"

    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for file in files:
            relative = file.relative_to(ROOT).as_posix()
            info = zipfile.ZipInfo(f"{root_name}/{relative}", date_time=(2020, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            mode = file.stat().st_mode & 0o777
            info.external_attr = (stat.S_IFREG | mode) << 16
            archive.writestr(info, file.read_bytes())

    with tar_path.open("wb") as raw_output:
        with gzip.GzipFile(filename="", mode="wb", fileobj=raw_output, compresslevel=9, mtime=0) as compressed:
            with tarfile.open(fileobj=compressed, mode="w") as archive:
                for file in files:
                    relative = file.relative_to(ROOT).as_posix()
                    info = archive.gettarinfo(str(file), arcname=f"{root_name}/{relative}")
                    info.mtime = 0
                    info.uid = info.gid = 0
                    info.uname = info.gname = ""
                    with file.open("rb") as handle:
                        archive.addfile(info, handle)

    checksum_path = output / "SHA256SUMS.txt"
    checksum_path.write_text(
        f"{digest(zip_path)}  {zip_path.name}\n{digest(tar_path)}  {tar_path.name}\n",
        encoding="utf-8",
    )
    print(f"Created {zip_path}")
    print(f"Created {tar_path}")
    print(f"Created {checksum_path}")


if __name__ == "__main__":
    main()

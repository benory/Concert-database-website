#!/usr/bin/env python3
"""Package the website's structured datasets into a reproducible ZIP download."""
import argparse
import json
import os
from pathlib import Path
import tempfile
import zipfile

DATASETS = (
    "concerts.json", "programs.json", "composers.json", "people.json",
    "sources.json", "editions.json", "archives.json", "edition-scans.json",
)


def package(data_dir, output):
    # Read and validate every table before replacing the existing download.
    tables = {}
    for name in DATASETS:
        content = (data_dir / name).read_bytes()
        if not isinstance(json.loads(content), list):
            raise ValueError(f"{name} must contain an array of records")
        tables[name] = content
    output.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary = tempfile.mkstemp(prefix=".data-download-", suffix=".tmp", dir=output.parent)
    os.close(descriptor)
    try:
        with zipfile.ZipFile(temporary, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
            for name, content in tables.items():
                member = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
                member.create_system = 3
                member.external_attr = 0o100644 << 16
                archive.writestr(member, content, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
        if not output.exists() or output.read_bytes() != Path(temporary).read_bytes():
            os.chmod(temporary, 0o644)
            os.replace(temporary, output)
        print(f"Data download ready: {len(tables)} JSON tables ({output.stat().st_size:,} bytes)")
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, default=Path("assets/data"))
    parser.add_argument("--output", type=Path, default=Path("assets/downloads/early-music-concerts-data.zip"))
    arguments = parser.parse_args()
    package(arguments.data_dir, arguments.output)

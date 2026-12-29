name: Release

on:
  push:
    tags:
      - "v*"

permissions:
  contents: write

jobs:
  build-and-release:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: "3.11"
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - name: Install dependencies
        run: python -m pip install --disable-pip-version-check -r requirements.txt
      - name: Run checks
        run: |
          python -m compileall -q .
          node --check static/app.js
          python -m unittest discover -s tests -v
      - name: Build archives
        run: python scripts/build_release.py --version "${GITHUB_REF_NAME#v}"
      - name: Publish GitHub Release
        uses: softprops/action-gh-release@v2
        with:
          generate_release_notes: true
          files: |
            dist/EmberRPG-*.zip
            dist/EmberRPG-*.tar.gz
            dist/SHA256SUMS.txt

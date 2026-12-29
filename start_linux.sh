#!/usr/bin/env bash
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

PYTHON=""
for candidate in python3.11 python3 python; do
  if command -v "$candidate" >/dev/null 2>&1 && "$candidate" -c 'import sys; raise SystemExit(0 if sys.version_info >= (3, 11) else 1)' >/dev/null 2>&1; then
    PYTHON="$candidate"
    break
  fi
done

if [[ -z "$PYTHON" ]]; then
  echo "Python 3.11 or newer was not found. Install it and run this script again." >&2
  exit 1
fi

if [[ ! -x ".venv/bin/python" ]]; then
  echo "Creating a private Python environment for the first launch..."
  "$PYTHON" -m venv .venv
fi

if ! .venv/bin/python -c 'import fastapi, uvicorn, httpx, cryptography, multipart' >/dev/null 2>&1; then
  echo "Installing or repairing missing application dependencies..."
  .venv/bin/python -m pip install --disable-pip-version-check --no-warn-script-location -r requirements.txt
fi

exec .venv/bin/python run.py

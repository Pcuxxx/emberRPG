from __future__ import annotations

import os
from pathlib import Path
from cryptography.fernet import Fernet, InvalidToken

from database import data_dir

_KEY_FILE = data_dir() / ".vault.key"


def _cipher() -> Fernet:
    if not _KEY_FILE.exists():
        key = Fernet.generate_key()
        _KEY_FILE.write_bytes(key)
        try:
            os.chmod(_KEY_FILE, 0o600)
        except OSError:
            pass
    return Fernet(_KEY_FILE.read_bytes())


def encrypt_secret(value: str) -> str:
    if not value:
        return ""
    return _cipher().encrypt(value.encode("utf-8")).decode("ascii")


def decrypt_secret(value: str) -> str:
    if not value:
        return ""
    try:
        return _cipher().decrypt(value.encode("ascii")).decode("utf-8")
    except (InvalidToken, OSError, ValueError):
        return ""

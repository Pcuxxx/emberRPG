from __future__ import annotations

import threading
import time
import urllib.error
import urllib.request
import webbrowser

import uvicorn

HOST = "127.0.0.1"
PORT = 8765
URL = f"http://{HOST}:{PORT}"


def open_browser_when_ready() -> None:
    """Open the UI as soon as the local health endpoint actually responds."""
    deadline = time.monotonic() + 30
    request = urllib.request.Request(f"{URL}/api/health", headers={"Accept": "application/json"})
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(request, timeout=0.5) as response:
                if response.status == 200:
                    webbrowser.open(URL, new=2)
                    return
        except (urllib.error.URLError, TimeoutError, OSError):
            time.sleep(0.15)


if __name__ == "__main__":
    threading.Thread(target=open_browser_when_ready, name="ember-browser", daemon=True).start()
    uvicorn.run(
        "app:app",
        host=HOST,
        port=PORT,
        reload=False,
        access_log=False,
        log_level="warning",
        server_header=False,
    )

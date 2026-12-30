from __future__ import annotations

import logging
import threading
import time
import urllib.error
import urllib.request
import webbrowser

import uvicorn

HOST = "127.0.0.1"
PORT = 8765
URL = f"http://{HOST}:{PORT}"
logger = logging.getLogger("ember")


def configure_logging() -> None:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
        datefmt="%H:%M:%S",
        force=True,
    )
    # Use one consistent console format for Uvicorn and Ember messages.
    for name in ("uvicorn", "uvicorn.error", "uvicorn.access"):
        target = logging.getLogger(name)
        target.handlers.clear()
        target.propagate = True


def open_browser_when_ready() -> None:
    """Open the UI as soon as the local health endpoint actually responds."""
    deadline = time.monotonic() + 30
    request = urllib.request.Request(f"{URL}/api/health", headers={"Accept": "application/json"})
    while time.monotonic() < deadline:
        try:
            ping_started = time.perf_counter()
            with urllib.request.urlopen(request, timeout=0.5) as response:
                if response.status == 200:
                    logger.info(
                        "PING %s/api/health -> HTTP %d | %.1f ms",
                        URL,
                        response.status,
                        (time.perf_counter() - ping_started) * 1000,
                    )
                    webbrowser.open(URL, new=2)
                    return
        except (urllib.error.URLError, TimeoutError, OSError):
            time.sleep(0.15)
    logger.error("PING %s/api/health timed out; browser was not opened", URL)


if __name__ == "__main__":
    configure_logging()
    logger.info("Ember RPG launcher | starting local server at %s", URL)
    threading.Thread(target=open_browser_when_ready, name="ember-browser", daemon=True).start()
    uvicorn.run(
        "app:app",
        host=HOST,
        port=PORT,
        reload=False,
        access_log=False,
        log_level="info",
        access_log=False,
        log_config=None,
        server_header=False,
    )

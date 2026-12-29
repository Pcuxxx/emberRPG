from __future__ import annotations

import threading
import time
import webbrowser

import uvicorn


def open_browser() -> None:
    time.sleep(1.2)
    webbrowser.open("http://127.0.0.1:8765", new=2)


if __name__ == "__main__":
    threading.Thread(target=open_browser, daemon=True).start()
    uvicorn.run("app:app", host="127.0.0.1", port=8765, reload=False, access_log=False)

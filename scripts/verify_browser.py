"""Run native browser assertions and save the browser-generated PMD fixture."""
import argparse
from html.parser import HTMLParser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import subprocess
import tempfile
from threading import Thread

ROOT = Path(__file__).resolve().parents[1]


class Result(HTMLParser):
    def __init__(self):
        super().__init__()
        self.target = None
        self.result = None
        self.logs = []
        self.xml = []

    def handle_starttag(self, tag, attrs):
        if tag == "pre":
            attrs = dict(attrs)
            self.target = attrs.get("id")
            if self.target == "results":
                self.result = attrs.get("data-result")

    def handle_endtag(self, tag):
        if tag == "pre":
            self.target = None

    def handle_data(self, data):
        if self.target == "results":
            self.logs.append(data)
        if self.target == "runtime-xml":
            self.xml.append(data)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("browser", help="Path or command for Chromium or Chrome")
    parser.add_argument("fixture", type=Path)
    args = parser.parse_args()

    def handler(*values):
        return SimpleHTTPRequestHandler(*values, directory=ROOT)

    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, tempfile.TemporaryDirectory() as profile:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            command = [args.browser, "--headless", "--disable-gpu", "--no-first-run", "--disable-background-networking",
                       "--user-data-dir=" + profile, "--dump-dom", "--virtual-time-budget=15000",
                       f"http://127.0.0.1:{server.server_port}/tests/"]
            process = subprocess.run(command, capture_output=True, encoding="utf-8", errors="replace", timeout=80)
        finally:
            server.shutdown()
    result = Result()
    result.feed(process.stdout)
    print("".join(result.logs))
    if process.returncode or result.result != "pass" or not result.xml:
        raise SystemExit(process.stderr or "Browser tests did not finish successfully")
    args.fixture.write_text("".join(result.xml), encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()

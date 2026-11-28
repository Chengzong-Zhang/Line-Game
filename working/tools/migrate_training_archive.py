"""Resume the LIFELINE B/C release backup. Requires Python 3.11+, requests and gh."""
import argparse
import concurrent.futures
import contextlib
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import threading
import time
import zipfile

import requests

REPO = "Chengzong-Zhang/Line-Game-Experiment-Archive"
API = "https://api.github.com"
BASE = f"{API}/repos/{REPO}"
TAG = "bc-2026-11-24"
TITLE = "LIFELINE training archive · 2026-11-24"
PREPARED = Path(__file__).resolve().parents[1] / "tmp" / "github-bc-20261124"
TRANSIENT = {408, 429, 500, 502, 503, 504}


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def inventory(folder):
    index = folder / "backup-index.json"
    parts = json.loads(index.read_bytes())["parts"]
    names = {part["asset"] for part in parts}
    expected = {f"{'B' if i <= 15 else 'C'}-{i:03}.zip" for i in range(1, 51)}
    require(len(parts) == 50 and names == expected, "Incomplete or unexpected index")
    seen = set()
    result = []
    for part in parts:
        name = part["asset"]
        paths = [p for p in (folder / name, folder / "remaining-assets" / name) if p.is_file()]
        require(len(paths) == 1, f"Missing or ambiguous volume: {name}")
        path = paths[0]
        require(path.stat().st_size == part["bytes"], f"Wrong local size: {name}")
        require(re.fullmatch("[0-9a-f]{64}", part["sha256"]), f"Bad digest: {name}")
        for file, size, h in part["files"]:
            allowed = ("local_artifacts/model_free/" if name.startswith("B-") else
                       "research/iclr2027/results/pilot/size_transfer_v1_transfer_all_3families/")
            require(file.startswith(allowed) and ".." not in file.split("/") and file not in seen
                    and size >= 0 and re.fullmatch("[0-9a-f]{64}", h), f"Invalid file entry: {file}")
            seen.add(file)
        result.append((path, part))
    require(len(seen) == 18807, "Unexpected source file count")
    result.insert(0, (index, dict(asset=index.name, sha256=digest(index), bytes=index.stat().st_size)))
    return result


def check_bytes(path, part):
    require(path.stat().st_size == part["bytes"] and digest(path) == part["sha256"],
            f"Content mismatch: {part['asset']}")
    if "files" not in part:
        return
    with zipfile.ZipFile(path) as archive:
        records = part["files"]
        require(json.loads(archive.read("ARCHIVE-MANIFEST.json")) == records,
                f"Embedded manifest mismatch: {part['asset']}")
        require(len(archive.infolist()) == len(records) + 1 and
                set(archive.namelist()) == {"ARCHIVE-MANIFEST.json", *(r[0] for r in records)},
                "Archive member list mismatch")
        for name, size, sha in records:
            require(archive.getinfo(name).file_size == size, f"Wrong size: {name}")
            with archive.open(name) as f:
                require(hashlib.file_digest(f, "sha256").hexdigest() == sha, f"Wrong hash: {name}")


@contextlib.contextmanager
def single_instance(folder):
    import msvcrt
    with (folder / "transfer.lock").open("a+b") as stream:
        if stream.tell() == 0:
            stream.write(b"0")
            stream.flush()
        stream.seek(0)
        try:
            msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError as exc:
            raise ValueError("Another migration process already holds this archive.") from exc
        try:
            yield
        finally:
            stream.seek(0)
            msvcrt.locking(stream.fileno(), msvcrt.LK_UNLCK, 1)


class Remote:
    def __init__(self):
        proc = subprocess.run(["gh", "auth", "token", "--hostname", "github.com"],
                              capture_output=True, text=True)
        require(proc.returncode == 0 and proc.stdout.strip(), "Sign in first: gh auth login --hostname github.com")
        self.headers = {"Authorization": f"Bearer {proc.stdout.strip()}", "Accept": "application/vnd.github+json"}
        self.release = None

    def call(self, method, url, **kwargs):
        headers = {**self.headers, **kwargs.pop("headers", {})}
        # requests removes Authorization on cross-host redirects to signed asset URLs.
        return requests.request(method, url, headers=headers, timeout=(15, 300), **kwargs)

    def metadata(self, url, **params):
        with self.call("GET", url, params=params) as response:
            response.raise_for_status()
            return response.json()

    def open_release(self):
        repo = self.metadata(BASE)
        require(repo["private"] and repo["full_name"] == REPO, "Destination must be the designated private repository.")
        matches = [r for r in self.metadata(BASE + "/releases", per_page=100)
                   if r["tag_name"] == TAG or (r["draft"] and r["name"] == TITLE)]
        require(len(matches) == 1, "Expected exactly one existing archive release or draft.")
        self.release = matches[0]
        require(self.release["name"] == TITLE, "Unexpected release title.")
        print(f"Private destination: {REPO}, release {self.release['id']}", flush=True)

    def assets(self):
        return {a["name"]: a for a in self.metadata(self.release["assets_url"], per_page=100)}

    def upload(self, path, part, attempt=0):
        assets = self.assets()
        names = recovery_names(path, part)
        # A browser upload or an interrupted POST can reserve the canonical
        # name indefinitely. Leave that entry alone and use a stable alias.
        asset = next((assets[n] for n in names if n in assets and assets[n]["state"] == "uploaded"), None)
        name = path.name
        if asset is None:
            name = next((n for n in names if n not in assets), None)
            if name is None or (name != path.name and attempt < 2):
                states = ", ".join(f"{n}={assets[n]['state']}" for n in names if n in assets)
                raise TimeoutError(f"Pending release assets: {states}")
        if asset is None:
            url = self.release["upload_url"].split("{", 1)[0]
            require(url == f"https://uploads.github.com/repos/{REPO}/releases/{self.release['id']}/assets",
                    "Unexpected upload destination")
            require(digest(path) == part["sha256"], f"Local volume changed: {path.name}")
            print("Uploading", name, flush=True)
            with path.open("rb") as f, self.call("POST", url, params={"name": name},
                                                  headers={"Content-Type": "application/octet-stream"}, data=f) as resp:
                if resp.status_code == 422:  # Browser or previous attempt may have uploaded it.
                    asset = self.assets().get(name)
                    if not asset:
                        resp.raise_for_status()
                else:
                    resp.raise_for_status()
                    asset = resp.json()
        if asset["state"] != "uploaded":
            raise TimeoutError(f"{path.name} is still being received by GitHub")
        require(asset["size"] == part["bytes"], f"Remote name collision: {path.name}")
        if asset.get("digest"):
            require(asset["digest"] == "sha256:" + part["sha256"], f"Remote hash conflict: {path.name}")
        return asset

    def download_verify(self, asset, part, folder):
        with tempfile.TemporaryDirectory(dir=folder, prefix="roundtrip-") as tmp:
            path = Path(tmp) / "download"
            with self.call("GET", asset["url"], headers={"Accept": "application/octet-stream"}, stream=True) as resp:
                resp.raise_for_status()
                with path.open("wb") as f:
                    for chunk in resp.iter_content(1024 * 1024):
                        f.write(chunk)
            check_bytes(path, part)


def recovery_names(path, part):
    return [path.name, f"{path.stem}-recovery-{part['sha256'][:12]}{path.suffix}"]


def transfer(folder, jobs, workers):
    remote = Remote()
    remote.open_release()
    record = folder / "verified-downloads.json"
    receipts = json.loads(record.read_bytes()) if record.exists() else {}
    guard = threading.Lock()

    def one(job):
        path, part = job
        for attempt in range(5):
            try:
                asset = remote.upload(path, part, attempt)
                key = [REPO, remote.release["id"], asset["id"], asset["updated_at"], part["sha256"]]
                with guard:
                    verified = receipts.get(path.name) == key
                if not verified:
                    remote.download_verify(asset, part, folder)
                    with guard:
                        receipts[path.name] = key
                        tmp = record.with_suffix(".tmp")
                        tmp.write_text(json.dumps(receipts, indent=1), encoding="utf8")
                        tmp.replace(record)
                print("Verified download:", path.name, flush=True)
                return
            except (requests.RequestException, TimeoutError) as exc:
                status = getattr(getattr(exc, "response", None), "status_code", None)
                if attempt == 4 or (status is not None and status not in TRANSIENT):
                    raise
                print(f"Retry {attempt + 1}: {path.name} ({type(exc).__name__}, HTTP {status})", flush=True)
                time.sleep(min(60, 5 * 2 ** attempt))
    failures = []
    with concurrent.futures.ThreadPoolExecutor(workers) as pool:
        pending = {pool.submit(one, job): job[0].name for job in jobs}
        for future in concurrent.futures.as_completed(pending):
            name = pending[future]
            try:
                future.result()
            except (OSError, requests.RequestException, ValueError, zipfile.BadZipFile) as exc:
                failures.append(name)
                print(f"Pending: {name} ({type(exc).__name__}); continuing other volumes", flush=True)
    require(not failures, "Rerun to finish: " + ", ".join(sorted(failures)))
    latest = remote.assets()
    aliases = []
    for path, part in jobs:
        a = next((latest[n] for n in recovery_names(path, part) if n in latest
                  and latest[n]["state"] == "uploaded" and receipts[path.name] ==
                  [REPO, remote.release["id"], latest[n]["id"], latest[n]["updated_at"], part["sha256"]]), None)
        require(a is not None,
                f"Remote asset changed since verification: {path.name}")
        if a["name"] != path.name:
            aliases.append(f"- `{a['name']}` restores `{path.name}`")
    changes = {"draft": False, "tag_name": TAG} if remote.release["draft"] else {}
    if aliases:
        section = "\n\n### Recovery filenames\n\n" + "\n".join(aliases)
        body = remote.release.get("body") or ""
        if section not in body:
            changes["body"] = body + section
    if changes:
        with remote.call("PATCH", remote.release["url"], json=changes) as resp:
            resp.raise_for_status()
            remote.release = resp.json()
    require(not remote.release["draft"] and remote.release["tag_name"] == TAG, "Publication not confirmed")
    volumes = [part for _, part in jobs if "files" in part]
    file_count = sum(len(part["files"]) for part in volumes)
    print(f"RESTORE VERIFIED: {len(volumes)} volumes, {file_count:,} files.",
          remote.release["html_url"], flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path, default=PREPARED)
    parser.add_argument("--workers", type=int, choices=(1, 2, 3, 4), default=2)
    parser.add_argument("--check-local", action="store_true", help="Verify the local archive without contacting GitHub")
    args = parser.parse_args()
    folder = args.folder.resolve()
    jobs = inventory(folder)
    if args.check_local:
        with concurrent.futures.ThreadPoolExecutor(args.workers) as pool:
            list(pool.map(lambda j: check_bytes(*j), jobs))
        print("LOCAL VERIFIED: 50 volumes, 18,807 files.")
    else:
        with single_instance(folder):
            transfer(folder, jobs, args.workers)


if __name__ == "__main__":
    try:
        main()
    except requests.RequestException as exc:
        status = getattr(getattr(exc, "response", None), "status_code", None)
        # Signed download URLs and credentials must never appear in console output.
        sys.exit(f"GitHub transfer stopped ({type(exc).__name__}, HTTP {status}). Check network/auth and rerun.")
    except (OSError, ValueError, zipfile.BadZipFile) as exc:
        sys.exit(str(exc))

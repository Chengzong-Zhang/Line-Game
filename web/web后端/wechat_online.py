"""Opt-in WeChat identity and durable mixed-player rooms, separate from legacy /ws.

Run one ASGI worker: room broadcasts are process-local; SQLite still uses CAS to
protect acknowledged actions. No AppSecret, session_key or openid reaches clients.
"""
from __future__ import annotations

import asyncio
import base64
import binascii
from collections import defaultdict, deque
from contextlib import closing, contextmanager
import hashlib
import http.client as http_client
import json
import io
import importlib.util
import os
from pathlib import Path
import re
import secrets
import sqlite3
import struct
import subprocess
import time
import unicodedata
import warnings
from typing import Callable
from urllib.parse import urlencode

import jwt
from fastapi import APIRouter, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import Response

_board_spec = importlib.util.spec_from_file_location("wechat_board_validation", Path(__file__).with_name("board_validation.py"))
_board_validation = importlib.util.module_from_spec(_board_spec)
_board_spec.loader.exec_module(_board_validation)
TOPOLOGY_ROOM_PROTOCOL_VERSION = _board_validation.TOPOLOGY_ROOM_PROTOCOL_VERSION
canonicalize_topology_room_settings = _board_validation.canonicalize_topology_room_settings
topology_canonical_vertex_ids = _board_validation.topology_canonical_vertex_ids
topology_settings_requested = _board_validation.topology_settings_requested

ROOT = Path(__file__).resolve().parents[2]
_ladder_spec = importlib.util.spec_from_file_location("wechat_ladder", Path(__file__).with_name("wechat_ladder.py"))
ladder = importlib.util.module_from_spec(_ladder_spec)
_ladder_spec.loader.exec_module(ladder)
VALIDATOR = ROOT / "wechat/minigame/tools/validate-action.mjs"
BOT_BRIDGE = ROOT / "web/tools/online_bot_bridge.mjs"
AUDIENCE = "lifeline-wechat-v1"
PROTOCOL = 1
ROOM_TTL = 24 * 60 * 60
TOKEN_TTL = 2 * 60 * 60
LINK_TTL = 5 * 60
MAX_ACTIONS = 3000
MAX_AVATAR_BYTES = 256 * 1024
MAX_AVATAR_SIDE = 512
MAX_AVATAR_DATA_URL = 4 * ((MAX_AVATAR_BYTES + 2) // 3) + 32
SOCKET_IO_TIMEOUT = 2
EMOTE_CAPABILITY = "emote-v1"
BOT_MEMBER = "@AI:WHITE"
PLAYER_COLORS = ('BLACK', 'WHITE', 'PURPLE', 'GREEN', 'ORANGE', 'CYAN', 'PINK', 'BROWN', 'LIME', 'NAVY', 'GOLD', 'TEAL', 'MAGENTA', 'SLATE', 'CORAL')
PLAYER_CHOICES = frozenset(("human", "minimax", "padded-cnn", "grid-gnn", "topology-gnn",
                            "dqn", "ppo", "sac", "gail", "gan", "ai-easy", "ai-medium",
                            "ai-hard", "ai-ultimate", "three-player", "hex-player", "greedy"))
PLAYER_VERSIONS = frozenset(("legacy", "2026092201", "2026092202", "2026092203"))
NATIVE_PLAYER_VERSIONS = {"three-player": frozenset(("three-player-policy-v1", "three-player-policy-v2",
                                                     "three-player-search-v4-round12")),
                          "hex-player": frozenset(("hex-player-policy-v1", "hex-player-search-v5"))}
PROTECTION_RULE_SYMMETRIC = "symmetric-v1"
PROTECTION_RULE_DUEL_FIRST_UNPROTECTED = "duel-first-unprotected-v1"
PROTECTION_RULES = frozenset((PROTECTION_RULE_SYMMETRIC, PROTECTION_RULE_DUEL_FIRST_UNPROTECTED))


def bind_legacy_protection_rule(room):
    """Materialize the old symmetric rule without changing its state hash."""
    if not isinstance(room, dict):
        return room
    for key in ("settings", "pendingSettings"):
        settings = room.get(key)
        if isinstance(settings, dict) and not topology_settings_requested(settings) and "protectionRule" not in settings:
            room[key] = {**settings, "protectionRule": PROTECTION_RULE_SYMMETRIC}
    return room


def is_bot(member):
    return isinstance(member, str) and member.startswith(("@AI:", "ai:"))


def active_colors(settings):
    return PLAYER_COLORS[:settings.get("playerCount", 2)]


def player_setup(settings):
    """Old clients retain botCount; new clients explicitly configure every seat."""
    if "playerSetup" in settings:
        return {color: settings["playerSetup"][color] for color in active_colors(settings)}
    colors = active_colors(settings)
    bots = set(colors[len(colors) - settings.get("botCount", 0):]) if settings.get("botCount") else set()
    return {color: {"choice": "minimax" if len(colors) == 2 else "ai-easy",
                    "depth": 2, "version": "2026092201"} if color in bots else
                   {"choice": "human", "depth": 3, "version": "2026092201"} for color in colors}


def random_initial_positions(grid_size, player_count, board_shape, previous):
    radius = grid_size - 1
    extent = 2 * radius if board_shape == "hexagon" else radius
    points = [[x, y] for y in range(extent + 1) for x in range(extent + 1)
              if (board_shape == "hexagon" and radius <= x + y <= 3 * radius)
              or (board_shape == "diamond")
              or (board_shape == "triangle" and x + y <= radius)]
    def distance(point, other):
        dx, dy = point[0] - other[0], point[1] - other[1]
        return max(abs(dx), abs(dy), abs(dx + dy))
    def draw():
        available, chosen, result = points.copy(), [], {}
        for color in PLAYER_COLORS[:player_count]:
            if chosen:
                scores = [min(distance(point, other) for other in chosen) for point in available]
                best = max(scores)
                candidates = [point for point, score in zip(available, scores) if 4 * score >= 3 * best]
            else:
                candidates = available
            point = candidates[secrets.randbelow(len(candidates))]
            result[color] = point
            chosen.append(point)
            available.remove(point)
        return result
    result = draw()
    for _ in range(8):
        if result != previous:
            break
        result = draw()
    if result == previous:
        result["BLACK"], result["WHITE"] = result["WHITE"], result["BLACK"]
    return result


def random_initial_roots(settings):
    """Draw one persisted root-v2 layout through the shared, bounded JS rules."""
    payload = {key: settings.get(key) for key in ("gridSize", "playerCount", "rootMode", "boardShape")}
    payload["previous"] = settings.get("initialRoots")
    try:
        result = subprocess.run([os.getenv("LIFELINE_NODE", "node"), str(ROOT / "web/tools/generate_online_roots.mjs")],
                                input=canonical(payload).encode(), capture_output=True, timeout=15, check=True,
                                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        roots = json.loads(result.stdout)
        if not isinstance(roots, dict):
            raise ValueError("invalid roots")
        return roots
    except (OSError, subprocess.SubprocessError, ValueError):
        fail("RULE_SERVICE_UNAVAILABLE", 503)


class BotBridgeUnavailable(RuntimeError):
    pass


async def evaluate_shared_bot(settings, actions):
    try:
        process = await asyncio.create_subprocess_exec(
            os.getenv("LIFELINE_NODE", "node"), str(BOT_BRIDGE),
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        output, _ = await asyncio.wait_for(process.communicate(canonical({
            "settings": settings, "actions": actions,
            "botColors": [color for color, setup in player_setup(settings).items()
                          if setup["choice"] != "human"]}).encode()), 15)
    except asyncio.CancelledError:
        if "process" in locals() and process.returncode is None:
            process.kill()
            await process.communicate()
        raise
    except (OSError, asyncio.TimeoutError) as exc:
        if "process" in locals() and process.returncode is None:
            process.kill()
            await process.communicate()
        raise BotBridgeUnavailable("AI runtime unavailable") from exc
    if process.returncode:
        raise BotBridgeUnavailable("AI runtime failed")
    try:
        result = json.loads(output)
    except ValueError as exc:
        raise BotBridgeUnavailable("AI runtime returned invalid output") from exc
    if not isinstance(result, dict) or not isinstance(result.get("success"), bool):
        raise BotBridgeUnavailable("AI runtime returned an invalid result")
    return result
FIXED_EMOTES = frozenset(("👏", "😭", "😎", "🤝", "❓", "🤔", "💀", "👎", "😓", "😤"))
STORE_COLUMNS = {
    "wx_users": ["subject", "uid"],
    "wx_rooms": ["code", "revision", "expires", "document"],
    "wx_commands": ["room", "match_id", "command_id", "uid", "hash"],
}
ACCOUNT_COLUMNS = {
    "wx_web_accounts": ["subject", "uid", "display_name"],
    "wx_link_codes": ["digest", "web_subject", "expires", "created"],
}
PROFILE_COLUMNS = {
    "wx_profiles": ["uid", "display_name", "avatar_mime", "avatar_blob", "avatar_hash", "updated"],
}


def fail(code: str, status: int = 400):
    raise HTTPException(status, detail=code)


def canonical(value) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)


def validate_display_name(value):
    if not isinstance(value, str):
        fail("INVALID_DISPLAY_NAME", 422)
    # Reject before trimming so invisible controls are not silently accepted.
    if any(unicodedata.category(character) in ("Cc", "Cf", "Cs", "Zl", "Zp") for character in value):
        fail("INVALID_DISPLAY_NAME", 422)
    value = value.strip()
    if not 1 <= len(value) <= 24:
        fail("INVALID_DISPLAY_NAME", 422)
    return value


def decode_avatar(value):
    """Validate pixels and store a fresh metadata-free PNG/JPEG, never raw input."""
    if value is None:
        return None, None, None
    if not isinstance(value, str) or len(value) > MAX_AVATAR_DATA_URL:
        fail("INVALID_AVATAR", 422)
    match = re.fullmatch(r"data:image/(png|jpeg);base64,([A-Za-z0-9+/]*={0,2})", value)
    if not match:
        fail("INVALID_AVATAR", 422)
    try:
        raw = base64.b64decode(match[2], validate=True)
    except (binascii.Error, ValueError):
        fail("INVALID_AVATAR", 422)
    if not raw or len(raw) > MAX_AVATAR_BYTES or base64.b64encode(raw).decode("ascii") != match[2]:
        fail("INVALID_AVATAR", 422)
    expected = "PNG" if match[1] == "png" else "JPEG"
    if (expected == "PNG" and (not raw.startswith(b"\x89PNG\r\n\x1a\n") or not raw.endswith(b"\x00\x00\x00\x00IEND\xaeB`\x82"))
            or expected == "JPEG" and (not raw.startswith(b"\xff\xd8") or not raw.endswith(b"\xff\xd9"))):
        fail("INVALID_AVATAR", 422)
    try:
        from PIL import Image, ImageOps, UnidentifiedImageError
    except ImportError:
        fail("AVATAR_SERVICE_UNAVAILABLE", 503)
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(raw)) as image:
                if (image.format != expected or getattr(image, "n_frames", 1) != 1
                        or not all(1 <= side <= MAX_AVATAR_SIDE for side in image.size)):
                    fail("INVALID_AVATAR", 422)
                image.verify()
            with Image.open(io.BytesIO(raw)) as image:
                image.load()  # verify() alone does not decode JPEG entropy data.
                pixels = ImageOps.exif_transpose(image).convert("RGBA" if expected == "PNG" else "RGB")
                clean = Image.frombytes(pixels.mode, pixels.size, pixels.tobytes())
                output = io.BytesIO()
                clean.save(output, format=expected, **({"quality": 90} if expected == "JPEG" else {}))
                normalized = output.getvalue()
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError, TypeError, IndexError,
            OverflowError, struct.error, Image.DecompressionBombError, Image.DecompressionBombWarning):
        fail("INVALID_AVATAR", 422)
    if len(normalized) > MAX_AVATAR_BYTES:
        fail("INVALID_AVATAR", 422)
    return "image/" + match[1], normalized, hashlib.sha256(normalized).hexdigest()


async def close_socket(socket, code):
    # A stalled transport must not hold an acknowledged action or a reconnect.
    try:
        await asyncio.wait_for(socket.close(code=code), SOCKET_IO_TIMEOUT)
    except Exception:
        pass


async def send_socket(socket, message):
    await asyncio.wait_for(socket.send_json(message), SOCKET_IO_TIMEOUT)


class WechatStore:
    def __init__(self, database):
        self.database = Path(database).resolve()
        if self.database.exists():
            # Reject other applications' databases before changing journal mode
            # or creating tables. Existing empty/corrupt files are not new stores.
            if not self.database.is_file():
                raise ValueError("Expected a dedicated WeChat database file")
            with closing(sqlite3.connect(self.database.as_uri() + "?mode=ro", uri=True, timeout=5)) as db:
                self.validate_schema(db)
        self.database.parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as db:
            # Recheck before writes if another initializer created the database.
            if db.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchone():
                self.validate_schema(db)
            db.execute("PRAGMA journal_mode=WAL")
            db.execute("CREATE TABLE IF NOT EXISTS wx_users (subject TEXT PRIMARY KEY, uid TEXT UNIQUE NOT NULL)")
            db.execute("CREATE TABLE IF NOT EXISTS wx_rooms (code TEXT PRIMARY KEY, revision INTEGER NOT NULL, expires INTEGER NOT NULL, document TEXT NOT NULL)")
            db.execute("CREATE TABLE IF NOT EXISTS wx_commands (room TEXT NOT NULL, match_id TEXT NOT NULL, command_id TEXT NOT NULL, uid TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY(room, match_id, command_id))")
            # Additive, transactional v1/v2 -> v3 migration. Legacy identity/room
            # rows are never rewritten by startup; failed DDL rolls back.
            db.execute("BEGIN IMMEDIATE")
            self.migrate_accounts(db)

    @staticmethod
    def migrate_accounts(db):
        db.execute("CREATE TABLE IF NOT EXISTS wx_web_accounts (subject TEXT PRIMARY KEY, uid TEXT UNIQUE NOT NULL, display_name TEXT NOT NULL)")
        db.execute("CREATE TABLE IF NOT EXISTS wx_link_codes (digest TEXT PRIMARY KEY, web_subject TEXT NOT NULL, expires INTEGER NOT NULL, created INTEGER NOT NULL)")
        db.execute("CREATE TABLE IF NOT EXISTS wx_profiles (uid TEXT PRIMARY KEY, display_name TEXT, avatar_mime TEXT, avatar_blob BLOB, avatar_hash TEXT, updated INTEGER NOT NULL)")
        ladder.migrate(db)
        db.execute("PRAGMA user_version=6")

    @staticmethod
    def validate_schema(db):
        tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        base, accounts = set(STORE_COLUMNS), set(STORE_COLUMNS) | set(ACCOUNT_COLUMNS)
        version = db.execute("PRAGMA user_version").fetchone()[0]
        full = accounts | set(PROFILE_COLUMNS)
        expected = {0: base, 1: base, 2: accounts, 3: full,
                    4: full | set(ladder.legacy.TABLES), 5: full | set(ladder.legacy.TABLES) | set(ladder.V2_TABLES),
                    6: full | set(ladder.TABLES)}
        if version not in expected or tables != expected[version]:
            raise ValueError("Unsupported WeChat database version")
        for table, columns in {**STORE_COLUMNS, **ACCOUNT_COLUMNS, **PROFILE_COLUMNS, **ladder.TABLES}.items():
            if table not in tables:
                continue
            if [row[1] for row in db.execute(f"PRAGMA table_info({table})")] != columns:
                raise ValueError("Unsupported WeChat database schema")

    @contextmanager
    def connect(self):
        db = sqlite3.connect(self.database, timeout=5)
        try:
            with db:
                yield db
        finally:
            db.close()

    def identity(self, subject):
        with self.connect() as db:
            db.execute("INSERT OR IGNORE INTO wx_users VALUES (?,?)", (subject, secrets.token_hex(16)))
            return db.execute("SELECT uid FROM wx_users WHERE subject=?", (subject,)).fetchone()[0]

    def subject(self, uid):
        with self.connect() as db:
            row = db.execute("SELECT subject FROM wx_users WHERE uid=?", (uid,)).fetchone()
        return row[0] if row else None

    def exists(self, uid):
        with self.connect() as db:
            return db.execute("SELECT 1 FROM wx_users WHERE uid=? UNION ALL SELECT 1 FROM wx_web_accounts WHERE uid=?", (uid, uid)).fetchone() is not None

    def web_identity(self, subject, display_name):
        with self.connect() as db:
            db.execute("INSERT INTO wx_web_accounts VALUES (?,?,?) ON CONFLICT(subject) DO UPDATE SET display_name=excluded.display_name",
                       (subject, secrets.token_hex(16), display_name))
            return db.execute("SELECT uid FROM wx_web_accounts WHERE subject=?", (subject,)).fetchone()[0]

    def web_uid(self, subject):
        with self.connect() as db:
            row = db.execute("SELECT uid FROM wx_web_accounts WHERE subject=?", (subject,)).fetchone()
        return row[0] if row else None

    def profile(self, uid, provider):
        with self.connect() as db:
            web = db.execute("SELECT display_name FROM wx_web_accounts WHERE uid=?", (uid,)).fetchone()
            wechat = db.execute("SELECT 1 FROM wx_users WHERE uid=?", (uid,)).fetchone()
            custom = db.execute("SELECT display_name,avatar_hash FROM wx_profiles WHERE uid=?", (uid,)).fetchone()
        if not web and not wechat:
            fail("ACCOUNT_DELETED", 401)
        return {"uid": uid, "displayName": custom[0] if custom and custom[0] is not None else web[0] if web else "微信玩家",
                "avatarUrl": f"/api/wechat/account/avatar/{uid}/{custom[1]}" if custom and custom[1] else None, "provider": provider,
                "linkedWeb": bool(web), "linkedWechat": bool(wechat)}

    def update_profile(self, uid, changes, avatar):
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            if not db.execute("SELECT 1 FROM wx_users WHERE uid=? UNION ALL SELECT 1 FROM wx_web_accounts WHERE uid=?", (uid, uid)).fetchone():
                fail("ACCOUNT_DELETED", 401)
            old = db.execute("SELECT display_name,avatar_mime,avatar_blob,avatar_hash FROM wx_profiles WHERE uid=?", (uid,)).fetchone()
            name, mime, blob, digest = old or (None, None, None, None)
            if "displayName" in changes:
                name = changes["displayName"]
            if "avatarDataUrl" in changes:
                mime, blob, digest = avatar
            db.execute("INSERT INTO wx_profiles VALUES (?,?,?,?,?,?) ON CONFLICT(uid) DO UPDATE SET display_name=excluded.display_name,avatar_mime=excluded.avatar_mime,avatar_blob=excluded.avatar_blob,avatar_hash=excluded.avatar_hash,updated=excluded.updated",
                       (uid, name, mime, blob, digest, int(time.time())))

    def avatar(self, uid, digest):
        if not re.fullmatch(r"[0-9a-f]{32}", uid) or not re.fullmatch(r"[0-9a-f]{64}", digest):
            fail("AVATAR_NOT_FOUND", 404)
        with self.connect() as db:
            row = db.execute("SELECT avatar_mime,avatar_blob FROM wx_profiles WHERE uid=? AND avatar_hash=?", (uid, digest)).fetchone()
        if not row or row[0] not in ("image/png", "image/jpeg") or not row[1]:
            fail("AVATAR_NOT_FOUND", 404)
        return row

    def issue_link_code(self, web_subject):
        now = int(time.time())
        code = "".join(secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(26))
        digest = hashlib.sha256(code.encode()).hexdigest()
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("DELETE FROM wx_link_codes WHERE expires<=?", (now,))
            if db.execute("SELECT count(*) FROM wx_link_codes WHERE web_subject=? AND created>?", (web_subject, now - 60)).fetchone()[0] >= 5:
                fail("TOO_MANY_REQUESTS", 429)
            if db.execute("SELECT count(*) FROM wx_link_codes").fetchone()[0] >= 5000:
                fail("LINK_CAPACITY", 503)
            db.execute("INSERT INTO wx_link_codes VALUES (?,?,?,?)", (digest, web_subject, now + LINK_TTL, now))
        return {"code": code, "expiresIn": LINK_TTL}

    @staticmethod
    def require_no_active_rooms(db, *uids):
        for (raw,) in db.execute("SELECT document FROM wx_rooms WHERE expires>?", (int(time.time()),)):
            room = json.loads(raw)
            if room["status"] != "closed" and any(uid in room["players"].values() for uid in uids):
                fail("ACCOUNT_IN_ROOM", 409)

    def link(self, uid, code):
        digest = hashlib.sha256(code.encode()).hexdigest()
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT web_subject,expires FROM wx_link_codes WHERE digest=?", (digest,)).fetchone()
            if not row or row[1] <= time.time():
                fail("LINK_CODE_INVALID", 400)
            subject = row[0]
            web = db.execute("SELECT uid FROM wx_web_accounts WHERE subject=?", (subject,)).fetchone()
            if not web or not db.execute("SELECT 1 FROM wx_users WHERE uid=?", (uid,)).fetchone():
                fail("ACCOUNT_DELETED", 401)
            old_uid = web[0]
            if old_uid == uid:
                fail("ACCOUNT_ALREADY_LINKED", 409)
            if db.execute("SELECT 1 FROM wx_web_accounts WHERE uid=?", (uid,)).fetchone() or db.execute("SELECT 1 FROM wx_users WHERE uid=?", (old_uid,)).fetchone():
                fail("ACCOUNT_LINK_CONFLICT", 409)
            self.require_no_active_rooms(db, uid, old_uid)
            ladder.merge_identity(db, uid, old_uid)
            db.execute("UPDATE wx_web_accounts SET uid=? WHERE subject=?", (uid, subject))
            # The explicitly customized WeChat profile wins as a whole. If it
            # has never been customized, carry the prior Web profile forward.
            db.execute("INSERT OR IGNORE INTO wx_profiles SELECT ?,display_name,avatar_mime,avatar_blob,avatar_hash,updated FROM wx_profiles WHERE uid=?", (uid, old_uid))
            db.execute("DELETE FROM wx_profiles WHERE uid=?", (old_uid,))
            # Retain completed/closed match history and command ownership when
            # the two identities explicitly merge. No moves/hashes are changed.
            for room_code, raw in db.execute("SELECT code,document FROM wx_rooms").fetchall():
                room = json.loads(raw)
                if old_uid in room["players"].values():
                    room["players"] = {player: uid if member == old_uid else member for player, member in room["players"].items()}
                    db.execute("UPDATE wx_rooms SET document=? WHERE code=?", (canonical(room), room_code))
            db.execute("UPDATE wx_commands SET uid=? WHERE uid=?", (uid, old_uid))
            db.execute("DELETE FROM wx_link_codes WHERE web_subject=?", (subject,))
        return old_uid

    def unlink(self, uid):
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            self.require_no_active_rooms(db, uid)
            row = db.execute("SELECT subject FROM wx_web_accounts WHERE uid=?", (uid,)).fetchone()
            if not row:
                fail("ACCOUNT_NOT_LINKED", 409)
            db.execute("UPDATE wx_web_accounts SET uid=? WHERE uid=?", (secrets.token_hex(16), uid))
            db.execute("DELETE FROM wx_link_codes WHERE web_subject=?", (row[0],))

    def delete_account(self, uid):
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            codes = [code for code, raw in db.execute("SELECT code,document FROM wx_rooms")
                     if uid in json.loads(raw)["players"].values()]
            for code in codes:
                db.execute("DELETE FROM wx_commands WHERE room=?", (code,))
                db.execute("DELETE FROM wx_rooms WHERE code=?", (code,))
            db.execute("DELETE FROM wx_commands WHERE uid=?", (uid,))
            # WeChat deletion never deletes a preexisting password account.
            # Separate it and revoke its old shared-room sessions.
            web = db.execute("SELECT subject FROM wx_web_accounts WHERE uid=?", (uid,)).fetchone()
            if web:
                db.execute("DELETE FROM wx_link_codes WHERE web_subject=?", (web[0],))
                db.execute("UPDATE wx_web_accounts SET uid=? WHERE uid=?", (secrets.token_hex(16), uid))
            db.execute("DELETE FROM wx_users WHERE uid=?", (uid,))
            db.execute("DELETE FROM wx_profiles WHERE uid=?", (uid,))
            ladder.delete_identity(db, uid)
        return codes

    def room(self, code):
        if not isinstance(code, str) or not re.fullmatch(r"[A-Z2-9]{8}", code):
            fail("ROOM_NOT_FOUND", 404)
        with self.connect() as db:
            row = db.execute("SELECT document,expires FROM wx_rooms WHERE code=?", (code,)).fetchone()
        if not row:
            fail("ROOM_NOT_FOUND", 404)
        if row[1] <= time.time():
            fail("ROOM_EXPIRED", 410)
        return bind_legacy_protection_rule(json.loads(row[0]))

    def active_room(self, uid):
        with self.connect() as db:
            # The bounded table is deliberately simple; no production account DB migration.
            rows = db.execute("SELECT document FROM wx_rooms WHERE expires>?", (int(time.time()),)).fetchall()
        for (raw,) in rows:
            room = bind_legacy_protection_rule(json.loads(raw))
            if uid in room["players"].values() and room["status"] != "closed":
                return room
        return None

    def create(self, room):
        now = int(time.time())
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            ladder.expire(db, now)
            db.execute("DELETE FROM wx_commands WHERE room IN (SELECT code FROM wx_rooms WHERE expires<=?)", (now,))
            db.execute("DELETE FROM wx_rooms WHERE expires<=?", (now,))
            if db.execute("SELECT count(*) FROM wx_rooms").fetchone()[0] >= 1000:
                fail("ROOM_CAPACITY", 503)
            db.execute("INSERT INTO wx_rooms VALUES (?,?,?,?)", (room["code"], room["revision"], room["expiresAt"], canonical(room)))

    def command(self, room, match_id, command_id):
        with self.connect() as db:
            return db.execute("SELECT uid,hash FROM wx_commands WHERE room=? AND match_id=? AND command_id=?", (room, match_id, command_id)).fetchone()

    def commit(self, room, previous_revision, command=None):
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            ladder.settle(db, room)
            changed = db.execute("UPDATE wx_rooms SET revision=?,expires=?,document=? WHERE code=? AND revision=?",
                                 (room["revision"], room["expiresAt"], canonical(room), room["code"], previous_revision)).rowcount
            if changed != 1:
                fail("STALE_ROOM", 409)
            if command:
                db.execute("INSERT INTO wx_commands VALUES (?,?,?,?,?)", command)
            for action_id, action in zip(room["actionIds"], room["actions"]):
                if action_id.startswith("server_"):
                    actor = room["players"][action["player"]]
                    owner = room["players"][room.get("humanPlayer", "BLACK")] if is_bot(actor) else actor
                    db.execute("INSERT OR IGNORE INTO wx_commands VALUES (?,?,?,?,?)", (room["code"], room["matchId"], action_id, owner, hashlib.sha256(canonical(action).encode()).hexdigest()))

    def leaderboard(self, uid, kind, offset):
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            ladder.expire(db, int(time.time()))
            return ladder.board(db, uid, kind, offset)


    def commit_room_switch(self, previous, previous_revision, destination, destination_revision):
        # Closing the unused room and accepting its owner into the destination
        # must commit together. A stale CAS or failed second write rolls back both.
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            for room, revision in ((previous, previous_revision), (destination, destination_revision)):
                changed = db.execute("UPDATE wx_rooms SET revision=?,expires=?,document=? WHERE code=? AND revision=?",
                                     (room["revision"], room["expiresAt"], canonical(room), room["code"], revision)).rowcount
                if changed != 1:
                    fail("STALE_ROOM", 409)


async def exchange_wechat(code, app_id, secret):
    # A fixed TLS destination with no redirects and no URL logging. Generic
    # HTTP request logs must never contain the AppSecret or one-time code.
    def fetch():
        connection = http_client.HTTPSConnection("api.weixin.qq.com", timeout=8)
        try:
            query = urlencode({"appid": app_id, "secret": secret, "js_code": code, "grant_type": "authorization_code"})
            connection.request("GET", "/sns/jscode2session?" + query)
            response = connection.getresponse()
            raw = response.read(8193)
            if response.status != 200 or len(raw) > 8192:
                raise ValueError("Bad upstream response")
            return json.loads(raw)
        finally:
            connection.close()
    try:
        data = await asyncio.to_thread(fetch)
    except (OSError, http_client.HTTPException, ValueError):
        fail("WECHAT_UNAVAILABLE", 503)
    if not isinstance(data, dict) or data.get("errcode") or not isinstance(data.get("openid"), str) or not 1 <= len(data["openid"]) <= 128:
        fail("LOGIN_FAILED", 401)
    return data["openid"]  # Intentionally discard session_key/unionid.


# Each accepted fingerprint selects a fixed directory and complete source
# manifest for an immutable predecessor runtime. Missing installation keeps
# the existing current-runtime guard.
RANKED_PREDECESSOR_R6_MANIFEST_SHA256 = "be66a221143f501ecb6b20869c333558d0c6279b96c89ba36a9ccdc9060d03d7"
RANKED_PREDECESSOR_R6_FINGERPRINT = "4d36330909bacc0f2e69657da168b01194a617536d8589048b45c26de013ab6a"
RANKED_PREDECESSOR_R6_FILES = 266
RANKED_PREDECESSOR_R4_MANIFEST_SHA256 = "d756e423ec1ada529b36bd146213f6d6d84253d99b1669e3a2ab210e63abdfaa"
RANKED_PREDECESSOR_R4_FINGERPRINT = "6e8f99d6e218a33c6363d1efe1ee827954da269eee3854d61bfdc846946cf331"
RANKED_PREDECESSOR_R4_FILES = 594
RANKED_PREDECESSOR_20261113_MANIFEST_SHA256 = "e768e4090285706763a32c74f5f7f705fc2a6fa25e440b9ed70804426f69b418"
RANKED_PREDECESSOR_20261113_FINGERPRINT = "02fa411013b297d1712dc745a02b9b6909892ac296df00e636e008d89515e568"
RANKED_PREDECESSOR_20261113_FILES = 1191


def ranked_predecessor_validator(expected_runtime):
    if expected_runtime == RANKED_PREDECESSOR_R6_FINGERPRINT:
        directory = "ranked-predecessor-r6"
        manifest_sha256 = RANKED_PREDECESSOR_R6_MANIFEST_SHA256
        release_id = "wechat-service-all-20261029-r6"
        file_count = RANKED_PREDECESSOR_R6_FILES
    elif expected_runtime == RANKED_PREDECESSOR_R4_FINGERPRINT:
        directory = "ranked-predecessor-r4"
        manifest_sha256 = RANKED_PREDECESSOR_R4_MANIFEST_SHA256
        release_id = "wechat-service-all-20261030-r4"
        file_count = RANKED_PREDECESSOR_R4_FILES
    elif expected_runtime == RANKED_PREDECESSOR_20261113_FINGERPRINT:
        directory = "ranked-predecessor-20261113"
        manifest_sha256 = RANKED_PREDECESSOR_20261113_MANIFEST_SHA256
        release_id = "wechat-service-all-20261113-r1"
        file_count = RANKED_PREDECESSOR_20261113_FILES
    else:
        return None
    base = ROOT / directory
    if not base.exists() and not base.is_symlink():
        return None
    try:
        if base.is_symlink() or not base.is_dir():
            raise ValueError("BAD_PREDECESSOR")
        manifest_path, tree = base / "release-manifest.json", base / "service"
        if manifest_path.is_symlink() or not manifest_path.is_file() or tree.is_symlink() or not tree.is_dir():
            raise ValueError("BAD_PREDECESSOR")
        raw = manifest_path.read_bytes()
        if hashlib.sha256(raw).hexdigest() != manifest_sha256:
            raise ValueError("BAD_PREDECESSOR")
        manifest = json.loads(raw)
        if manifest.get("releaseId") != release_id or manifest.get("kind") != "wechat-complete-runtime-release":
            raise ValueError("BAD_PREDECESSOR")
        expected = manifest.get("candidate")
        if not isinstance(expected, dict) or len(expected) != file_count:
            raise ValueError("BAD_PREDECESSOR")
        actual = {}
        for directory, dirs, files in os.walk(tree, followlinks=False):
            for name in dirs:
                if (Path(directory) / name).is_symlink():
                    raise ValueError("BAD_PREDECESSOR")
            for name in files:
                path = Path(directory) / name
                if path.is_symlink() or not path.is_file() or path.stat().st_nlink != 1:
                    raise ValueError("BAD_PREDECESSOR")
                relative = path.relative_to(tree).as_posix()
                if relative not in expected:
                    raise ValueError("BAD_PREDECESSOR")
                digest = hashlib.sha256()
                with path.open("rb") as source:
                    for block in iter(lambda: source.read(1024 * 1024), b""):
                        digest.update(block)
                actual[relative] = digest.hexdigest()
        if actual != expected:
            raise ValueError("BAD_PREDECESSOR")
        validator = tree / "wechat/minigame/tools/validate-action.mjs"
        if validator.relative_to(tree).as_posix() not in expected:
            raise ValueError("BAD_PREDECESSOR")
        return validator
    except (OSError, ValueError, TypeError, json.JSONDecodeError):
        # Do not run a partial predecessor or silently relax the fingerprint.
        fail("AI_VERSION_CHANGED", 409)


def verify_rules(settings, actions, action=None, *, ai_profile=None, ai_runtime=None, ranked_setup=None):
    if ai_runtime is not None and (not isinstance(ai_runtime, str) or re.fullmatch(r'[a-f0-9]{64}', ai_runtime) is None):
        fail("AI_VERSION_CHANGED", 409)
    payload = {"settings": settings, "actions": actions}
    if action is not None:
        payload["action"] = action
    if ai_profile is not None:
        payload["aiProfile"] = ai_profile
    if ai_runtime is not None:
        payload["aiRuntime"] = ai_runtime
    if ranked_setup is not None:
        payload["rankedSetup"] = ranked_setup
    validator = VALIDATOR
    if ai_runtime is not None and ranked_setup is None:
        validator = ranked_predecessor_validator(ai_runtime) or VALIDATOR
    try:
        process = subprocess.run([os.getenv("LIFELINE_NODE", "node"), str(validator)],
                                 input=canonical(payload).encode(), capture_output=True, timeout=15, check=False,
                                 creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    except (OSError, subprocess.TimeoutExpired):
        fail("RULE_SERVICE_UNAVAILABLE", 503)
    if process.returncode:
        if process.stderr.strip() == b"AI_VERSION_CHANGED":
            fail("AI_VERSION_CHANGED", 409)
        fail("INVALID_AI_DIFFICULTY" if ranked_setup and set(ranked_setup) == {"profile"}
             else "INVALID_SETTINGS" if ranked_setup else "INVALID_ACTION", 422)
    try:
        return json.loads(process.stdout)
    except ValueError:
        fail("RULE_SERVICE_UNAVAILABLE", 503)


class WechatService:
    def __init__(self, store, app_id, app_secret, token_secret, *, exchange: Callable = exchange_wechat, verifier=verify_rules, ai_verifier=verify_rules):
        if not app_id or not app_secret or len(token_secret) < 32:
            raise ValueError("WeChat credentials and a dedicated 32+ character JWT secret are required")
        self.store = store
        self.app_id, self.app_secret, self.token_secret = app_id, app_secret, token_secret
        self.exchange, self.verifier = exchange, verifier
        self.ai_verifier = ai_verifier
        self.connections = defaultdict(dict)
        self.emote_sockets = set()
        self.mutation_lock = asyncio.Lock()
        self.arrivals = {}
        self.bot_tasks = {}
        self.timer_tasks = {}
        self.timer_keys = {}

    @staticmethod
    def human_colors(room):
        return [color for color in active_colors(room["settings"])
                if room["players"].get(color) is not None and not is_bot(room["players"][color])]

    @staticmethod
    def bot_colors(room):
        return [color for color in active_colors(room["settings"]) if is_bot(room["players"].get(color))]

    @staticmethod
    def host_player(room):
        humans = WechatService.human_colors(room)
        return room.get("hostPlayer") if room.get("hostPlayer") in humans else (humans[0] if humans else None)

    @staticmethod
    def seat_members(settings, previous=None):
        previous = previous or {}
        return {color: ("@AI:" + color if setup["choice"] != "human" else
                        previous.get(color) if not is_bot(previous.get(color)) else None)
                for color, setup in player_setup(settings).items()}

    @staticmethod
    def room_runtime_options(room):
        # Existing ranked rooms commit the runtime with their scoring context.
        # Ordinary and legacy unversioned rooms retain their old call contract.
        context = room.get("rankedContext")
        return {"ai_runtime": context["runtime"]} if context is not None else {}

    @staticmethod
    def check_occupied_seats(room, settings):
        setup = player_setup(settings)
        if any(color not in setup or setup[color]["choice"] != "human"
               for color in WechatService.human_colors(room)):
            fail("ROOM_FULL", 409)

    @staticmethod
    def reset_ready(room):
        room["ready"] = {color: is_bot(member) for color, member in room["players"].items()}
        room["rematchVotes"] = {color: False for color in room["players"]}

    @staticmethod
    def reset_turn_deadline(room):
        room["turnDeadline"] = (time.time() + room["settings"]["turnTimeLimitSeconds"]
                                if room["status"] == "playing" and room["settings"].get("turnTimerEnabled")
                                and not room.get("undo", {}).get("pending") else None)

    @staticmethod
    def bot_room(room):
        return not room.get("rankedAI") and bool(WechatService.bot_colors(room))

    def schedule_timer(self, room):
        code = room["code"]
        deadline = room.get("turnDeadline")
        key = ((room["matchId"], room["seq"], room["state"]["stateHash"], deadline)
               if room["status"] == "playing" and deadline and not room.get("undo", {}).get("pending") else None)
        old = self.timer_tasks.get(code)
        if self.timer_keys.get(code) == key and old is not None and not old.done():
            return
        if old is not None and old is not asyncio.current_task():
            old.cancel()
        self.timer_keys.pop(code, None)
        self.timer_tasks.pop(code, None)
        if key is None:
            return
        task = asyncio.create_task(self.run_timer(code, key))
        self.timer_tasks[code], self.timer_keys[code] = task, key

        def finished(done):
            if self.timer_tasks.get(code) is done:
                self.timer_tasks.pop(code, None)
                self.timer_keys.pop(code, None)
            if not done.cancelled():
                done.exception()
        task.add_done_callback(finished)

    async def run_timer(self, code, key):
        try:
            await asyncio.sleep(max(0, key[3] - time.time()))
            async with self.mutation_lock:
                room = self.store.room(code)
                if (room["status"] != "playing" or room.get("undo", {}).get("pending")
                        or len(room["actions"]) >= MAX_ACTIONS
                        or (room["matchId"], room["seq"], room["state"]["stateHash"], room.get("turnDeadline")) != key):
                    return
                revision = room["revision"]
                action = {"type": "skip", "player": room["state"]["currentPlayer"]}
                state = await asyncio.to_thread(self.verifier, room["settings"], room["actions"], action, **self.room_runtime_options(room))
                room["actions"].append(action)
                room["actionIds"].append("timeout-" + secrets.token_hex(16))
                room["seq"] += 1
                room["state"] = state
                if state["gameOver"]:
                    room["status"] = "finished"
                self.reset_turn_deadline(room)
                room["revision"] += 1
                room["expiresAt"] = int(time.time()) + ROOM_TTL
                self.store.commit(room, revision)
            await self.broadcast(room)
            self.schedule_bot(room)
        except (HTTPException, OSError, KeyError, ValueError):
            return

    def schedule_bot(self, room):
        self.schedule_timer(room)
        if (not self.bot_room(room) or room["status"] != "playing"
                or room["state"]["currentPlayer"] not in self.bot_colors(room)
                or room.get("undo", {}).get("pending")):
            return
        task = self.bot_tasks.get(room["code"])
        if task is None or task.done():
            task = asyncio.create_task(self.run_bot(room["code"]))
            self.bot_tasks[room["code"]] = task
            code, scheduled_revision = room["code"], room["revision"]
            def finished(done):
                if self.bot_tasks.get(code) is not done:
                    return
                self.bot_tasks.pop(code, None)
                if not done.cancelled():
                    done.exception()
                try:
                    latest = self.store.room(code)
                except HTTPException:
                    return
                # A newer match/turn may have arrived while this task was running.
                # Retry only after a revision change, so a failed runtime cannot loop.
                last_bot = latest.get("lastBotResult") or {}
                recorded_failure = last_bot.get("success") is False and last_bot.get("revision") == latest["revision"]
                if latest["revision"] != scheduled_revision and not recorded_failure:
                    self.schedule_bot(latest)
            task.add_done_callback(finished)

    async def record_bot_failure(self, code, match_id, revision, color, reason, profile=None):
        try:
            async with self.mutation_lock:
                room = self.store.room(code)
                if (room["matchId"] != match_id or room["revision"] != revision
                        or room["status"] != "playing" or room["state"]["currentPlayer"] != color):
                    return
                room["revision"] += 1
                room["lastBotResult"] = {"success": False, "matchId": match_id, "seq": room["seq"],
                                         "color": color, "fallback": False, "revision": room["revision"],
                                         "reason": reason if isinstance(reason, str) and re.fullmatch(r"[A-Z0-9_:.-]{1,120}", reason)
                                         else "AI_RUNTIME_UNAVAILABLE"}
                if profile is not None:
                    room["lastBotResult"]["botProfile"] = profile
                self.store.commit(room, revision)
            await self.broadcast(room)
        except (HTTPException, OSError, KeyError, ValueError):
            return

    async def run_bot(self, code):
        try:
            async with self.mutation_lock:
                room = self.store.room(code)
                color = room["state"]["currentPlayer"]
                if (color not in self.bot_colors(room) or room["status"] != "playing"
                        or room.get("undo", {}).get("pending") or len(room["actions"]) >= MAX_ACTIONS):
                    return
                match_id, revision = room["matchId"], room["revision"]
                settings = dict(room["settings"])
                actions = [dict(action) for action in room["actions"]]
            legacy = [{"type": {"move": "player_move", "skip": "player_skip", "resign": "player_resign"}[action["type"]],
                       "color": action["player"], **({"point": action["point"]} if "point" in action else {})}
                      for action in actions]
            result = await evaluate_shared_bot(settings, legacy)
            action = result.get("action") if result.get("success") else None
            if not action or action.get("color") != color:
                await self.record_bot_failure(code, match_id, revision, color,
                                              result.get("reason", "AI_INVALID_DECISION"), result.get("botProfile"))
                return
            normalized = {"type": {"player_move": "move", "player_skip": "skip"}[action["type"]],
                          "player": color, **({"point": action["point"]} if "point" in action else {})}
            state = await asyncio.to_thread(self.verifier, settings, actions, normalized)
            async with self.mutation_lock:
                room = self.store.room(code)
                if (room["matchId"] != match_id or room["revision"] != revision
                        or room["status"] != "playing" or not self.bot_room(room)
                        or room["state"]["currentPlayer"] != color or color not in self.bot_colors(room)
                        or room.get("undo", {}).get("pending")):
                    return
                room["actions"].append(normalized)
                room["actionIds"].append("bot-" + secrets.token_hex(16))
                room["seq"] += 1
                room["state"] = state
                room["lastBotResult"] = {"success": True, "matchId": match_id, "seq": room["seq"], "color": color,
                                         "fallback": bool(result.get("fallback")),
                                         **{key: result[key] for key in ("fallbackReason", "botProfile", "modelInfo") if key in result}}
                if state["gameOver"]:
                    room["status"] = "finished"
                self.reset_turn_deadline(room)
                room["revision"] += 1
                room["expiresAt"] = int(time.time()) + ROOM_TTL
                self.store.commit(room, revision)
            await self.broadcast(room)
        except (BotBridgeUnavailable, asyncio.TimeoutError, HTTPException, OSError, KeyError, ValueError):
            # Keep the accepted history intact. A room refresh retries the turn.
            if "match_id" in locals() and "revision" in locals() and "color" in locals():
                await self.record_bot_failure(code, match_id, revision, color, "AI_RUNTIME_UNAVAILABLE")
            return

    def rate(self, key, limit=90):
        now = time.monotonic()
        if len(self.arrivals) >= 4096:
            self.arrivals = {k: q for k, q in self.arrivals.items() if q and q[-1] > now - 60}
            if len(self.arrivals) >= 4096 and key not in self.arrivals:
                fail("TOO_MANY_REQUESTS", 429)
        q = self.arrivals.setdefault(key, deque())
        while q and q[0] <= now - 60:
            q.popleft()
        if len(q) >= limit:
            fail("TOO_MANY_REQUESTS", 429)
        q.append(now)

    async def login(self, code):
        if not isinstance(code, str) or not 1 <= len(code) <= 256:
            fail("INVALID_CODE", 422)
        openid = await self.exchange(code, self.app_id, self.app_secret)
        # OpenIDs have platform-assigned entropy; hash them before persistence.
        # Keep identity stable when the signing secret is rotated.
        subject = hashlib.sha256(f"{self.app_id}:{openid}".encode()).hexdigest()
        uid = self.store.identity(subject)
        return self.session(uid, "wechat", subject)

    def session(self, uid, provider, identity):
        now = int(time.time())
        token = jwt.encode({"sub": uid, "provider": provider, "identity": identity, "aud": AUDIENCE, "iss": self.app_id,
                            "iat": now, "exp": now + TOKEN_TTL}, self.token_secret, algorithm="HS256")
        return {"token": token, "expiresIn": TOKEN_TTL, "protocol": PROTOCOL, "account": self.store.profile(uid, provider)}

    def web_login(self, account):
        subject = hashlib.sha256(f"web:{account['subject']}".encode()).hexdigest()
        uid = self.store.web_identity(subject, account["displayName"])
        return self.session(uid, "web", subject)

    def authenticate(self, token, *, allow_deleted=False):
        try:
            claims = jwt.decode(token, self.token_secret, algorithms=["HS256"], audience=AUDIENCE, issuer=self.app_id,
                                options={"require": ["sub", "aud", "iss", "iat", "exp"]})
            if not isinstance(claims["sub"], str) or not re.fullmatch(r"[0-9a-f]{32}", claims["sub"]):
                raise ValueError()
        except (jwt.PyJWTError, ValueError, TypeError):
            fail("UNAUTHORIZED", 401)
        provider = claims.get("provider", "wechat")  # v1 tokens remain valid until expiry.
        if provider not in ("wechat", "web"):
            fail("UNAUTHORIZED", 401)
        if ("identity" in claims and (not isinstance(claims["identity"], str)
                                     or not re.fullmatch(r"[0-9a-f]{64}", claims["identity"]))):
            fail("UNAUTHORIZED", 401)
        if provider == "web":
            if self.store.web_uid(claims.get("identity")) != claims["sub"]:
                fail("ACCOUNT_SESSION_CHANGED", 401)
        elif not allow_deleted:
            subject = self.store.subject(claims["sub"])
            if subject is None:
                fail("ACCOUNT_DELETED", 401)
            if claims.get("identity", subject) != subject:
                fail("UNAUTHORIZED", 401)
        claims["provider"] = provider
        return claims

    async def close_identity_connections(self, uid):
        for room_code, members in list(self.connections.items()):
            socket = members.pop(uid, None)
            if socket is not None:
                await close_socket(socket, 4008)
            if not members:
                self.connections.pop(room_code, None)

    async def link_account(self, token, code):
        claims = self.authenticate(token)
        if claims["provider"] != "wechat":
            fail("WECHAT_IDENTITY_REQUIRED", 403)
        self.rate(f"link:{claims['sub']}", 10)
        if not isinstance(code, str) or not re.fullmatch(r"[A-HJ-NP-Z2-9]{26}", code):
            fail("LINK_CODE_INVALID", 400)
        async with self.mutation_lock:
            claims = self.authenticate(token)
            old_uid = self.store.link(claims["sub"], code)
            result = self.session(claims["sub"], "wechat", self.store.subject(claims["sub"]))
        await self.close_identity_connections(old_uid)
        return result

    async def unlink_account(self, token, code):
        claims = self.authenticate(token)
        if claims["provider"] != "wechat":
            fail("WECHAT_IDENTITY_REQUIRED", 403)
        self.rate(f"unlink:{claims['sub']}", 5)
        if not isinstance(code, str) or not 1 <= len(code) <= 256:
            fail("INVALID_CODE", 422)
        openid = await self.exchange(code, self.app_id, self.app_secret)
        subject = hashlib.sha256(f"{self.app_id}:{openid}".encode()).hexdigest()
        async with self.mutation_lock:
            claims = self.authenticate(token)
            if subject != self.store.subject(claims["sub"]):
                fail("IDENTITY_MISMATCH", 403)
            self.store.unlink(claims["sub"])
            result = self.session(claims["sub"], "wechat", subject)
        # Account state may have been displayed through a former Web session.
        await self.close_identity_connections(claims["sub"])
        return result

    async def delete_account(self, uid, code, expected_subject=None):
        self.rate(f"deletion:{uid}", 5)
        if not isinstance(code, str) or not 1 <= len(code) <= 256:
            fail("INVALID_CODE", 422)
        # A fresh login code binds the destructive operation to the same person.
        openid = await self.exchange(code, self.app_id, self.app_secret)
        subject = hashlib.sha256(f"{self.app_id}:{openid}".encode()).hexdigest()
        if expected_subject is not None and expected_subject != subject:
            fail("IDENTITY_MISMATCH", 403)
        async with self.mutation_lock:
            existing = self.store.subject(uid)
            if existing is not None and existing != subject:
                fail("IDENTITY_MISMATCH", 403)
            codes = self.store.delete_account(uid)
        # All room members lose the removed room, while the other account remains.
        affected_codes = set(codes) | {room_code for room_code, members in self.connections.items() if uid in members}
        for room_code in affected_codes:
            connections = self.connections.pop(room_code, {})
            for member, socket in connections.items():
                await close_socket(socket, 4008 if member == uid else 4010)
        return {"protocol": PROTOCOL, "deleted": True, "roomsDeleted": len(codes)}

    @staticmethod
    def player(room, uid):
        for player, member in room["players"].items():
            if member == uid:
                return player
        fail("NOT_ROOM_MEMBER", 403)

    def view(self, room, uid, *, departing_player=None):
        color = departing_player or self.player(room, uid)
        profiles = {}
        for player, member in room["players"].items():
            if member is None:
                profiles[player] = None
            elif is_bot(member):
                profiles[player] = {"uid": member, "displayName": "AI", "avatarUrl": None}
            else:
                profile = self.store.profile(member, "wechat")
                profiles[player] = {key: profile[key] for key in ("uid", "displayName", "avatarUrl")}
        return {**{k: room[k] for k in ("code", "matchId", "revision", "seq", "status", "settings", "actions", "actionIds", "ready", "rematchVotes", "expiresAt")},
                **room["state"], "protocol": PROTOCOL, "player": color,
                "undo": room.get("undo", {"usedCount": 0, "pending": False, "votes": []}),
                "hostPlayer": self.host_player(room), "pendingSettings": room.get("pendingSettings"),
                "turnDeadline": room.get("turnDeadline"),
                "lastBotResult": room.get("lastBotResult"),
                "playerProfiles": profiles,
                "rankedAI": room.get("rankedAI"), "ladderResult": room.get("ladderResult"),
                "aiControllers": room.get("aiControllers"), "humanPlayer": room.get("humanPlayer"),
                "rankedForfeit": room.get("rankedForfeit", False),
                "members": {p: member is not None for p, member in room["players"].items()}, "bots": self.bot_colors(room)}

    @staticmethod
    def room_settings(body, *, rules_default="territory-v2",
                      protection_default=PROTECTION_RULE_SYMMETRIC):
        if topology_settings_requested(body):
            allowed = {"gridSize", "playerCount", "startPlayer", "rulesVersion", "boardShape", "boardDefinition",
                       "boardHash", "topologyProtocolVersion", "rootMode", "rootRulesVersion", "botCount", "turnOrder",
                       "undoEnabled", "undoMaxCount", "turnTimerEnabled", "turnTimeLimitSeconds"}
            if not isinstance(body, dict) or set(body) - allowed:
                fail("INVALID_SETTINGS", 422)
            count, size = body.get("playerCount", 2), body.get("gridSize", 7)
            first = body.get("startPlayer", "BLACK")
            undo, maximum = body.get("undoEnabled", False), body.get("undoMaxCount", 3)
            timer, seconds = body.get("turnTimerEnabled", False), body.get("turnTimeLimitSeconds", 60)
            if (type(count) is not int or not 2 <= count <= 6 or type(size) is not int or not 5 <= size <= 15
                    or first not in PLAYER_COLORS[:count] or body.get("botCount", 0) != 0
                    or type(undo) is not bool or type(maximum) is not int or not 1 <= maximum <= 100
                    or type(timer) is not bool or type(seconds) is not int or not 15 <= seconds <= 200
                    or body.get("topologyProtocolVersion") != TOPOLOGY_ROOM_PROTOCOL_VERSION):
                fail("INVALID_SETTINGS", 422)
            order = body.get("turnOrder")
            if "turnOrder" in body and (not isinstance(order, list) or len(order) != count
                    or any(not isinstance(player, str) for player in order) or set(order) != set(PLAYER_COLORS[:count]) or order[0] != first):
                fail("INVALID_SETTINGS", 422)
            canonical = canonicalize_topology_room_settings(body, PLAYER_COLORS[:count])
            if not canonical["ok"]:
                fail("INVALID_SETTINGS", 422)
            return {**canonical["settings"], "gridSize": size, "playerCount": count, "startPlayer": first,
                    **({"turnOrder": list(order)} if "turnOrder" in body else {}),
                    "botCount": 0, "undoEnabled": undo, "undoMaxCount": maximum,
                    "turnTimerEnabled": timer, "turnTimeLimitSeconds": seconds}
        if not isinstance(body, dict) or set(body) - {"gridSize", "boardShape", "startingPointMode", "initialPositions", "initialRoots", "rootMode", "rootRulesVersion", "undoEnabled", "undoMaxCount", "rulesVersion", "protectionRule", "playerCount", "startPlayer", "turnOrder", "botCount", "playerSetup", "turnTimerEnabled", "turnTimeLimitSeconds", "hintEnabled", "hintMaxCount"}:
            fail("INVALID_SETTINGS", 422)
        size = body.get("gridSize", 7)
        players = body.get("playerCount", 2)
        shape = body.get("boardShape", "hexagon" if type(players) is int and players >= 4 else "triangle")
        mode = body.get("startingPointMode", "default")
        if shape == "diamond" and type(players) is int and players >= 3 and mode == "default":
            # A diamond has only two distinguished acute vertices. For three
            # or more seats the service owns the one random draw and stores
            # the concrete roots so joins and reconnects never draw again.
            mode = "random"
        enabled = body.get("undoEnabled", False)
        count = body.get("undoMaxCount", 3)
        rules = body.get("rulesVersion", rules_default)
        protection = body.get("protectionRule", protection_default)
        first = body.get("startPlayer", "BLACK")
        hint = body.get("hintEnabled", False)
        hints = body.get("hintMaxCount", 3 if hint else 0)
        seconds = body.get("turnTimeLimitSeconds", 60)
        if (type(size) is not int or not 5 <= size <= 15 or shape not in ("triangle", "diamond", "hexagon")
                or mode not in ("default", "random", "custom") or type(enabled) is not bool
                or type(count) is not int or not 1 <= count <= 100
                or rules not in ("territory-v2", "territory-v3")
                or protection not in PROTECTION_RULES
                or type(players) is not int or not 2 <= players <= 15
                or (type(players) is int and players > 6 and mode == "default")
                or not isinstance(first, str) or first not in PLAYER_COLORS[:players]
                or type(body.get("botCount", 0)) is not int or not 0 <= body.get("botCount", 0) < players
                or type(body.get("turnTimerEnabled", False)) is not bool
                or type(seconds) is not int or not 15 <= seconds <= 200
                or type(hint) is not bool or type(hints) is not int or not (1 if hint else 0) <= hints <= 10):
            fail("INVALID_SETTINGS", 422)
        order = body.get("turnOrder")
        if "turnOrder" in body and (not isinstance(order, list) or len(order) != players
                or any(not isinstance(player, str) for player in order) or set(order) != set(PLAYER_COLORS[:players]) or order[0] != first):
            fail("INVALID_SETTINGS", 422)
        root_mode = body.get("rootMode", "classic")
        root_version = body.get("rootRulesVersion", "root-v1" if root_mode == "classic" else "root-v2")
        if (root_mode not in ("classic", "fixed-double", "relocate", "add")
                or root_version != ("root-v1" if root_mode == "classic" else "root-v2")
                or (root_mode != "classic" and (players != 2 or rules != "territory-v3" or body.get("botCount", 0) != 0))):
            fail("INVALID_SETTINGS", 422)
        roots = body.get("initialRoots")
        positions = body.get("initialPositions")
        if root_mode != "classic":
            if positions is not None or (mode == "default" and roots is not None) or (mode != "default" and not isinstance(roots, dict)):
                fail("INVALID_SETTINGS", 422)
            # The exact root geometry and history are verified by the Node rules engine below.
            positions = None
        else:
            if roots is not None:
                fail("INVALID_SETTINGS", 422)
            if mode == "random" and positions is None:
                positions = random_initial_positions(size, players, shape, None)
            if (mode == "default" and positions is not None) or (mode != "default" and not isinstance(positions, dict)):
                fail("INVALID_SETTINGS", 422)
        colors = PLAYER_COLORS[:players]
        if positions is not None:
            extent = (size - 1) * (2 if shape == "hexagon" else 1)
            def on_board(point):
                if shape == "hexagon":
                    return size - 1 <= sum(point) <= 3 * (size - 1)
                if shape == "diamond":
                    return True
                return sum(point) <= size - 1
            if (set(positions) != set(colors) or any(not isinstance(point, list) or len(point) != 2
                    or any(type(n) is not int or not 0 <= n <= extent for n in point)
                    or not on_board(point)
                    for point in positions.values())
                    or len({tuple(point) for point in positions.values()}) != players):
                fail("INVALID_SETTINGS", 422)
            positions = {color: list(positions[color]) for color in colors}
        setup = body.get("playerSetup")
        if "playerSetup" in body:
            if (not isinstance(setup, dict) or set(setup) - set(PLAYER_COLORS) or not set(colors).issubset(setup)):
                fail("INVALID_SETTINGS", 422)
            for color, value in setup.items():
                if (not isinstance(value, dict) or set(value) - {"choice", "depth", "version"}
                        or not isinstance(value.get("choice"), str) or value["choice"] not in PLAYER_CHOICES
                        or type(value.get("depth", 3)) is not int or value.get("depth", 3) not in (2, 3, 4)
                        or not isinstance(value.get("version", "2026092201"), str)
                        or value.get("version", "2026092201") not in
                        PLAYER_VERSIONS | NATIVE_PLAYER_VERSIONS.get(value.get("choice"), frozenset())):
                    fail("INVALID_SETTINGS", 422)
            setup = {color: {"choice": setup[color]["choice"], "depth": setup[color].get("depth", 3),
                             "version": setup[color].get("version", "2026092201")} for color in colors}
            if shape == "diamond":
                # Diamond play deliberately uses only topology-generic product
                # strategies.  Do not store a triangle/hex/model label and let
                # the JavaScript bridge silently normalize it to another AI.
                compatible = {"human", "minimax"} if players == 2 else {"human", "ai-easy", "ai-hard"}
                if any(value["choice"] not in compatible for value in setup.values()):
                    fail("INVALID_SETTINGS", 422)
            if players > 6 and any(value["choice"] not in ("human", "greedy", "ai-easy", "ai-hard") for value in setup.values()):
                fail("INVALID_SETTINGS", 422)
            if not any(value["choice"] == "human" for value in setup.values()):
                fail("HUMAN_SEAT_REQUIRED", 422)
        settings = {"gridSize": size, "playerCount": players, "startPlayer": first, "rulesVersion": rules,
                    "protectionRule": protection,
                    "turnTimerEnabled": body.get("turnTimerEnabled", False), "turnTimeLimitSeconds": seconds, "hintEnabled": hint, "hintMaxCount": hints,
                    "boardShape": shape, "undoEnabled": enabled, "undoMaxCount": count,
                    "botCount": body.get("botCount", 0)}
        if "turnOrder" in body:
            settings["turnOrder"] = list(order)
        if setup is not None:
            settings["playerSetup"] = setup
            settings["botCount"] = sum(value["choice"] != "human" for value in setup.values())
            if root_mode != "classic" and settings["botCount"]:
                fail("INVALID_SETTINGS", 422)
        if root_mode != "classic":
            settings.update(rootMode=root_mode, rootRulesVersion=root_version)
        if mode != "default":
            settings["startingPointMode"] = mode
            settings["initialPositions" if root_mode == "classic" else "initialRoots"] = positions if root_mode == "classic" else roots
        return settings

    async def advance_ai(self, room):
        """Bounded authoritative turn batch; a resume command continues bot-only turns."""
        human = room.get("humanPlayer", "BLACK")
        for _ in range(room["settings"]["playerCount"]):
            state = room["state"]
            if state["gameOver"] or state["currentPlayer"] == human:
                break
            if len(room["actions"]) >= MAX_ACTIONS:
                fail("MATCH_LIMIT", 409)
            actor = state["currentPlayer"]
            options = {"ai_profile": room.get("aiControllers", {}).get(actor, room["rankedAI"])}
            if room.get("rankedContext"):
                options["ai_runtime"] = room["rankedContext"]["runtime"]
            reply = await asyncio.to_thread(self.ai_verifier, room["settings"], room["actions"], **options)
            action = reply.pop("aiAction")
            if action.get("player") != actor:
                fail("RULE_SERVICE_UNAVAILABLE", 503)
            room["actions"].append(action)
            room["actionIds"].append("server_" + secrets.token_hex(16))
            room["seq"] += 1
            room["state"] = reply
        if room["state"]["gameOver"]:
            room["status"] = "finished"

    async def broadcast(self, room):
        async def send(uid, socket):
            try:
                await send_socket(socket, {"type": "room", "room": self.view(room, uid)})
            except Exception:
                members = self.connections.get(room["code"], {})
                if members.get(uid) is socket:
                    members.pop(uid, None)
                    if not members:
                        self.connections.pop(room["code"], None)
                await close_socket(socket, 1011)
        await asyncio.gather(*(send(uid, ws) for uid, ws in list(self.connections.get(room["code"], {}).items())))

    async def emote(self, uid, code, socket, message):
        # Transient social signals never mutate room documents or action hashes.
        if socket not in self.emote_sockets or self.connections.get(code, {}).get(uid) is not socket:
            fail("EMOTES_UNAVAILABLE", 409)
        self.rate(f"emote-packet:{uid}", 30)
        if (not isinstance(message, dict) or set(message) != {"type", "emoji", "matchId"}
                or message.get("type") != "emote" or not isinstance(message.get("emoji"), str)
                or message["emoji"] not in FIXED_EMOTES):
            fail("INVALID_EMOTE", 422)
        room = self.store.room(code)
        player = self.player(room, uid)
        if room["status"] == "closed" or message.get("matchId") != room["matchId"]:
            fail("EMOTES_UNAVAILABLE", 409)
        recent = self.arrivals.get(f"emote:{uid}")
        if recent and time.monotonic() - recent[-1] < 1:
            fail("EMOTE_RATE_LIMIT", 429)
        self.rate(f"emote:{uid}", 20)
        payload = {"type": "emote", "emote": {"id": secrets.token_hex(8), "emoji": message["emoji"],
                   "player": player, "matchId": room["matchId"]}}

        async def send(member, peer):
            try:
                await send_socket(peer, payload)
            except Exception:
                members = self.connections.get(code, {})
                if members.get(member) is peer:
                    members.pop(member, None)
                    if not members:
                        self.connections.pop(code, None)
                self.emote_sockets.discard(peer)
                await close_socket(peer, 1011)
        await asyncio.gather(*(send(member, peer) for member, peer in list(self.connections.get(code, {}).items())
                               if peer in self.emote_sockets and member in room["players"].values()))

    async def mutate(self, uid, operation, body, code=None, *, auth_token=None):
        self.rate(f"mutation:{uid}", 90)
        try:
            await asyncio.wait_for(self.mutation_lock.acquire(), 3)
        except asyncio.TimeoutError:
            fail("ROOM_BUSY", 503)
        try:
            if auth_token is not None and self.authenticate(auth_token)["sub"] != uid:
                fail("UNAUTHORIZED", 401)
            replaced_rooms = []
            departing_player = self.player(self.store.room(code), uid) if operation == "leave" else None
            result = await self._mutate(uid, operation, body, code, replaced_rooms=replaced_rooms)
        finally:
            self.mutation_lock.release()
        for previous in replaced_rooms:
            await self.broadcast(previous)
        await self.broadcast(result)
        self.schedule_bot(result)
        return self.view(result, uid, departing_player=departing_player)

    async def _mutate(self, uid, operation, body, code, *, replaced_rooms=None):
        # An HTTP request may have authenticated before a queued deletion acquired
        # the mutation lock. Never let it recreate a room for a removed identity.
        if not self.store.exists(uid):
            fail("ACCOUNT_DELETED", 401)
        if operation in ("create", "create-ai"):
            body = dict(body)
            require_new = body.pop("requireNew", False)
            capabilities = body.pop("topologyCapabilities", [])
            root_protocol = body.pop("rootProtocolVersion", None)
            if body.get("rootMode", "classic") != "classic" and root_protocol != 2:
                fail("ROOT_PROTOCOL_REQUIRED", 422)
            if topology_settings_requested(body) and (not isinstance(capabilities, list)
                    or TOPOLOGY_ROOM_PROTOCOL_VERSION not in capabilities):
                fail("TOPOLOGY_CAPABILITY_REQUIRED", 422)
            if type(require_new) is not bool:
                fail("INVALID_SETTINGS", 422)
            profile = body.get("profile") if operation == "create-ai" else None
            ranked = operation == "create-ai"
            prepared = await asyncio.to_thread(verify_rules, {}, [], ranked_setup=body) if ranked else None
            current = self.store.active_room(uid)
            if current:
                if require_new:
                    fail("ALREADY_IN_ROOM", 409)
                if ranked and (not current.get("rankedAI") or current.get("rankedContext", {}).get("key") != prepared["context"]["key"]):
                    fail("ALREADY_IN_ROOM", 409)
                return current
            settings = prepared.pop("settings") if ranked else self.room_settings(body)
            controllers = prepared.pop("controllers") if ranked else None
            human = prepared.pop("humanPlayer") if ranked else None
            context = prepared.pop("context") if ranked else None
            state = prepared if ranked else await asyncio.to_thread(self.verifier, settings, [])
            members = self.seat_members(settings)
            host = next(color for color, member in members.items() if member is None)
            members[host] = uid
            room = {"code": "".join(secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(8)),
                    "matchId": secrets.token_hex(16), "revision": 1, "seq": 0, "settings": settings,
                    "status": "waiting", "players": members, "hostPlayer": host, "actions": [], "actionIds": [],
                    "ready": {color: is_bot(member) for color, member in members.items()},
                    "rematchVotes": {color: False for color in members}, "pendingSettings": None, "turnDeadline": None,
                    "undo": {"usedCount": 0, "pending": False, "votes": []},
                    "state": state, "expiresAt": int(time.time()) + ROOM_TTL,
                    "rootProtocolVersions": {uid: 2} if root_protocol == 2 else {}}
            if settings["rulesVersion"] == "territory-v3":
                room["ladderVersion"] = ladder.VERSION
            if ranked:
                room.update(rankedAI=profile or "configured", aiControllers=controllers, humanPlayer=human, hostPlayer=human,
                    rankedContext=context, status="playing", ready={p: True for p in controllers},
                    rematchVotes={p: False for p in controllers},
                    players={p: uid if p == human else f"ai:{context['key']}:{p}" for p in controllers})
            self.store.create(room)
            if ranked and state["currentPlayer"] != human:
                await self.advance_ai(room)
                room["revision"] += 1
                self.store.commit(room, 1)
            return room
        room = self.store.room(code)
        revision = room["revision"]
        if room["status"] == "closed":
            fail("ROOM_CLOSED", 410)
        command = None
        abandoned = None
        if operation == "join":
            root_protocol = body.get("rootProtocolVersion")
            if room["settings"].get("rootMode", "classic") != "classic" and root_protocol != 2:
                fail("ROOT_PROTOCOL_REQUIRED", 422)
            if topology_settings_requested(room["settings"]):
                capabilities = body.get("topologyCapabilities", [])
                if not isinstance(capabilities, list) or TOPOLOGY_ROOM_PROTOCOL_VERSION not in capabilities:
                    fail("TOPOLOGY_CAPABILITY_REQUIRED", 422)
            if uid in room["players"].values():
                if root_protocol == 2 and room.get("rootProtocolVersions", {}).get(uid) != 2:
                    room.setdefault("rootProtocolVersions", {})[uid] = 2
                    room["revision"] += 1
                    self.store.commit(room, revision)
                return room
            seat = next((color for color in active_colors(room["settings"]) if room["players"].get(color) is None), None)
            if seat is None or room["status"] != "waiting":
                fail("ROOM_FULL", 409)
            current = self.store.active_room(uid)
            if current:
                # A prior "create room" tap must not trap its sole owner.
                # Preserve every room that has another player or progress.
                if not (current["status"] == "waiting"
                        and [member for member in current["players"].values() if member is not None and not is_bot(member)] == [uid]
                        and current["seq"] == 0 and not current["actions"] and not current["actionIds"]
                        and all(value is False for player, value in current["ready"].items()
                                if current["players"].get(player) != uid and not is_bot(current["players"].get(player)))
                        and all(value is False for value in current["rematchVotes"].values())):
                    fail("ALREADY_IN_ROOM", 409)
                abandoned = (current, current["revision"])
                current["status"] = "closed"
                current["revision"] += 1
            room["players"][seat] = uid
            if root_protocol == 2:
                room.setdefault("rootProtocolVersions", {})[uid] = 2
        else:
            player = self.player(room, uid)
            if body.get("matchId") != room["matchId"]:
                fail("STALE_MATCH", 409)
            if body.get("rootProtocolVersion") == 2:
                room.setdefault("rootProtocolVersions", {})[uid] = 2
            if operation == "ready":
                if room["status"] != "waiting":
                    return room
                room["ready"][player] = True
                if all(room["ready"].values()) and all(room["players"].values()):
                    room["status"] = "playing"
                    self.reset_turn_deadline(room)
            elif operation == "settings":
                if room.get("rankedAI"):
                    fail("SETTINGS_LOCKED", 409)
                if player != self.host_player(room):
                    fail("SETTINGS_LOCKED", 409)
                settings = self.room_settings(body.get("settings"), rules_default=room["settings"]["rulesVersion"],
                                              protection_default=room["settings"].get("protectionRule", PROTECTION_RULE_SYMMETRIC))
                if settings["rulesVersion"] != room["settings"]["rulesVersion"]:
                    fail("RULES_CHANGE_REQUIRES_NEW_ROOM", 409)
                if settings.get("rootMode", "classic") != "classic":
                    versions = room.get("rootProtocolVersions", {})
                    if any(versions.get(member) != 2 for member in room["players"].values() if member is not None and not is_bot(member)):
                        fail("ROOT_PROTOCOL_REQUIRED", 422)
                self.check_occupied_seats(room, settings)
                state = await asyncio.to_thread(self.verifier, settings, [])
                if room["status"] == "waiting":
                    room["state"], room["settings"] = state, settings
                    room["players"] = self.seat_members(settings, room["players"])
                    room["pendingSettings"] = None
                    room["lastBotResult"] = None
                    self.reset_ready(room)
                    self.reset_turn_deadline(room)
                else:
                    room["pendingSettings"] = settings
                    room["rematchVotes"] = {color: False for color in room["players"]}
                if settings["rulesVersion"] == "territory-v3": room["ladderVersion"] = ladder.VERSION
            elif operation == "rematch":
                if room["status"] != "finished":
                    fail("MATCH_NOT_FINISHED", 409)
                room["rematchVotes"][player] = True
                if all(room["rematchVotes"].get(color) for color in self.human_colors(room)):
                    if room.get("rankedContext"):
                        keys = ("gridSize", "playerCount", "boardShape", "startPlayer", "turnOrder", "startingPointMode", "rulesVersion", "protectionRule", "initialPositions")
                        prepared = await asyncio.to_thread(verify_rules, {}, [], ranked_setup={
                            "settings": {k: v for k, v in room["settings"].items() if k in keys}, "controllers": room["aiControllers"]})
                        room["settings"] = prepared["settings"]
                        room["rankedContext"] = prepared["context"]
                        room["players"] = {p: uid if p == room["humanPlayer"] else f"ai:{prepared['context']['key']}:{p}" for p in room["players"]}
                    else:
                        settings = room.get("pendingSettings") or room["settings"]
                        self.check_occupied_seats(room, settings)
                        room["settings"] = settings
                        room["pendingSettings"] = None
                        room["players"] = self.seat_members(settings, room["players"])
                        if room["settings"].get("startingPointMode") == "random":
                            if room["settings"].get("rootMode", "classic") == "classic":
                                room["settings"]["initialPositions"] = random_initial_positions(
                                    room["settings"]["gridSize"], room["settings"]["playerCount"], room["settings"]["boardShape"],
                                    room["settings"]["initialPositions"])
                            else:
                                room["settings"]["initialRoots"] = await asyncio.to_thread(random_initial_roots, room["settings"])
                    room.update(matchId=secrets.token_hex(16), seq=0, actions=[], actionIds=[], status="waiting",
                                ready={p: False for p in room["players"]}, rematchVotes={p: False for p in room["players"]},
                                undo={"usedCount": 0, "pending": False, "votes": []}, undoFloorSeq=0, lastBotResult=None,
                                state=await asyncio.to_thread(self.verifier, room["settings"], []))
                    self.reset_ready(room)
                    self.reset_turn_deadline(room)
                    room.pop("ratingPlayers", None)
                    room.pop("ladderResult", None)
                    room.pop("rankedForfeit", None)
                    if room["settings"]["rulesVersion"] == "territory-v3":
                        room["ladderVersion"] = ladder.VERSION
                    if room.get("rankedAI"):
                        room.update(status="playing", ready={p: True for p in room["players"]})
                        await self.advance_ai(room)
            elif operation == "advance-ai":
                if not room.get("rankedAI") or room["status"] != "playing":
                    return room
                await self.advance_ai(room)
            elif operation == "undo":
                if room.get("ladderResult"):
                    fail("RANKED_RESULT_FINAL", 409)
                undo = room.setdefault("undo", {"usedCount": 0, "pending": False, "votes": []})
                if (not room["settings"].get("undoEnabled") or room["status"] not in ("playing", "finished")
                        or not room["actions"] or room["seq"] <= room.get("undoFloorSeq", 0)
                        or undo["usedCount"] >= room["settings"].get("undoMaxCount", 3)):
                    fail("UNDO_UNAVAILABLE", 409)
                humans = self.human_colors(room)
                if len(humans) == 1 and self.bot_room(room) and not any(action["player"] == humans[0] for action in room["actions"]):
                    fail("UNDO_UNAVAILABLE", 409)
                if (type(body.get("accept")) is not bool or type(body.get("expectedSeq")) is not int
                        or body["expectedSeq"] != room["seq"] or body.get("beforeHash") != room["state"]["stateHash"]):
                    fail("STALE_POSITION", 409)
                if body["accept"] is False:
                    if not undo["pending"]:
                        fail("UNDO_NOT_PENDING", 409)
                    undo.update(pending=False, votes=[])
                    undo.pop("requester", None)
                    undo.pop("actionIndex", None)
                else:
                    # Keep the first requester's last placement or root action as the fixed
                    # target. The other player's approval must not select a
                    # different move, and later replies/PASS are removed too.
                    requester = undo.get("requester") if undo["pending"] else player
                    if requester is None and undo.get("votes"):
                        requester = undo["votes"][0]  # Persisted pre-target vote.
                    target = undo.get("actionIndex") if undo["pending"] else None
                    if target is None:
                        target = next((index for index in range(len(room["actions"]) - 1, -1, -1)
                                       if room["actions"][index].get("player") == requester
                                       and room["actions"][index].get("type") in ("move", "root_relocate", "root_add")), None)
                    if (type(target) is not int or not 0 <= target < len(room["actions"])
                            or room["actions"][target].get("player") != requester
                            or room["actions"][target].get("type") not in ("move", "root_relocate", "root_add")):
                        fail("UNDO_UNAVAILABLE", 409)
                    undo.update(requester=requester, actionIndex=target)
                    undo["pending"] = True
                    if player not in undo["votes"]:
                        undo["votes"].append(player)
                    if all(seat in undo["votes"] for seat in humans):
                        if target < room.get("undoFloorSeq", 0):
                            fail("UNDO_UNAVAILABLE", 409)
                        remaining = room["actions"][:target]
                        state = await asyncio.to_thread(self.verifier, room["settings"], remaining, **self.room_runtime_options(room))
                        room["actions"] = remaining
                        room["actionIds"] = room["actionIds"][:target]
                        room["seq"] = len(remaining)
                        room["state"] = state
                        room["lastBotResult"] = None
                        room["status"] = "finished" if state["gameOver"] else "playing"
                        undo.update(usedCount=undo["usedCount"] + 1, pending=False, votes=[])
                        undo.pop("requester", None)
                        undo.pop("actionIndex", None)
                self.reset_turn_deadline(room)
            elif operation == "leave":
                if room.get("rankedAI"):
                    if room.get("ladderVersion") and room["status"] == "playing":
                        normalized = {"type": "resign", "player": player}
                        room["state"] = await asyncio.to_thread(self.verifier, room["settings"], room["actions"], normalized, **self.room_runtime_options(room))
                        room["actions"].append(normalized)
                        room["actionIds"].append("server_" + secrets.token_hex(16))
                        room["seq"] += 1
                        if room.get("rankedContext"):
                            room["rankedForfeit"] = True
                    room["status"] = "closed"
                else:
                    others = [color for color in self.human_colors(room) if color != player]
                    if not others:
                        room["status"] = "closed"
                    else:
                        if room["status"] == "playing" and player not in room["state"].get("resignedPlayers", []):
                            action = {"type": "resign", "player": player}
                            room["state"] = await asyncio.to_thread(self.verifier, room["settings"], room["actions"], action, **self.room_runtime_options(room))
                            room["actions"].append(action)
                            room["actionIds"].append("leave-" + secrets.token_hex(16))
                            room["seq"] += 1
                            if room["state"]["gameOver"]:
                                room["status"] = "finished"
                        room.setdefault("ratingPlayers", dict(room["players"]))
                        room["players"][player] = None
                        room["ready"][player] = False
                        room["rematchVotes"][player] = False
                        room["hostPlayer"] = self.host_player(room)
                        room["undo"] = {**room.get("undo", {}), "pending": False, "votes": []}
                        # A departed human has no actor to resume a resurrected turn.
                        # Later undo votes may rewind play after this departure only.
                        room["undoFloorSeq"] = room["seq"]
                    self.reset_turn_deadline(room)
            elif operation == "actions":
                command_id = body.get("clientActionId")
                if not isinstance(command_id, str) or not re.fullmatch(r"[a-zA-Z0-9_-]{16,80}", command_id) or command_id.startswith("server_"):
                    fail("INVALID_COMMAND_ID", 422)
                digest = hashlib.sha256(canonical(body).encode()).hexdigest()
                old = self.store.command(code, room["matchId"], command_id)
                if old:
                    if old != (uid, digest):
                        fail("COMMAND_ID_REUSED", 409)
                    return room
                if room["status"] != "playing" or room["state"]["gameOver"]:
                    fail("MATCH_NOT_PLAYING", 409)
                if room.get("undo", {}).get("pending"):
                    fail("UNDO_PENDING", 409)
                if room.get("turnDeadline") and room["turnDeadline"] <= time.time():
                    self.schedule_timer(room)
                    fail("TURN_EXPIRED", 409)
                if type(body.get("expectedSeq")) is not int or body["expectedSeq"] != room["seq"] or body.get("beforeHash") != room["state"]["stateHash"]:
                    fail("STALE_POSITION", 409)
                if room["state"]["currentPlayer"] != player:
                    fail("NOT_YOUR_TURN", 409)
                action = body.get("action")
                if not isinstance(action, dict) or action.get("type") not in ("move", "skip", "resign", "root_relocate", "root_add"):
                    fail("INVALID_ACTION", 422)
                topology = topology_settings_requested(room["settings"])
                if topology:
                    if action["type"] in ("root_relocate", "root_add"):
                        fail("INVALID_ACTION", 422)
                    if set(action) - {"type", "vertexId"}:
                        fail("INVALID_ACTION", 422)
                    vertex = action.get("vertexId")
                    if action["type"] == "move":
                        if not isinstance(vertex, str) or vertex not in topology_canonical_vertex_ids(room["settings"]["boardDefinition"]):
                            fail("INVALID_ACTION", 422)
                    elif "vertexId" in action:
                        fail("INVALID_ACTION", 422)
                else:
                    if set(action) - {"type", "point"}:
                        fail("INVALID_ACTION", 422)
                    if action["type"] in ("move", "root_relocate", "root_add"):
                        if action["type"] != "move" and room["settings"].get("rootMode", "classic") == "classic":
                            fail("INVALID_ACTION", 422)
                        point = action.get("point")
                        if not isinstance(point, list) or len(point) != 2 or any(type(p) is not int for p in point):
                            fail("INVALID_ACTION", 422)
                    elif "point" in action:
                        fail("INVALID_ACTION", 422)
                if len(room["actions"]) >= MAX_ACTIONS - (room["settings"]["playerCount"] if room.get("rankedAI") else 0):
                    fail("MATCH_LIMIT", 409)
                normalized = {**action, "player": player}
                state = await asyncio.to_thread(self.verifier, room["settings"], room["actions"], normalized, **self.room_runtime_options(room))
                room["actions"].append(normalized)
                room["actionIds"].append(command_id)
                room["seq"] += 1
                room["state"] = state
                if room.get("rankedContext") and normalized["type"] == "resign":
                    room["rankedForfeit"] = True
                if room.get("rankedAI") and not room.get("rankedForfeit"):
                    await self.advance_ai(room)
                    state = room["state"]
                if state["gameOver"] or room.get("rankedForfeit"):
                    room["status"] = "finished"
                self.reset_turn_deadline(room)
                command = (code, room["matchId"], command_id, uid, digest)
            else:
                fail("UNKNOWN_OPERATION", 404)
        room["revision"] += 1
        room["expiresAt"] = int(time.time()) + ROOM_TTL
        if abandoned:
            previous, previous_revision = abandoned
            self.store.commit_room_switch(previous, previous_revision, room, revision)
            if replaced_rooms is not None:
                replaced_rooms.append(previous)
        else:
            self.store.commit(room, revision, command)
        return room


def create_router(service=None, *, web_authenticate=None, web_password_authenticate=None,
                  web_auth_mode="legacy-jwt"):
    if web_auth_mode not in ("legacy-jwt", "password"):
        raise ValueError("Unsupported Web authentication mode")
    if web_auth_mode == "password":
        # A public/default legacy signing key is never a proof of identity.
        web_authenticate = None
    else:
        web_password_authenticate = None
    router = APIRouter(prefix="/api/wechat")
    password_slots = asyncio.Semaphore(4)
    profile_slots = asyncio.Semaphore(4)

    def get_service():
        nonlocal service
        if service is None:
            settings = [os.getenv(k, "").strip() for k in ("WECHAT_APP_ID", "WECHAT_APP_SECRET", "WECHAT_JWT_SECRET", "WECHAT_DB_PATH")]
            if (os.getenv("WECHAT_ONLINE_ENABLED") != "1" or not all(settings) or len(settings[2]) < 32
                    or not Path(settings[3]).is_absolute()):
                fail("ONLINE_NOT_CONFIGURED", 503)
            try:
                store = WechatStore(settings[3])
            except (OSError, ValueError, sqlite3.DatabaseError):
                # Public status/login must not expose operator paths or database
                # details, and invalid configuration must never initialize them.
                fail("ONLINE_NOT_CONFIGURED", 503)
            service = WechatService(store, *settings[:3])
        return service

    async def body(request, limit=8192):
        raw = bytearray()
        async for chunk in request.stream():
            raw.extend(chunk)
            if len(raw) > limit:
                fail("REQUEST_TOO_LARGE", 413)
        try:
            def invalid_constant(value):
                raise ValueError(value)
            data = json.loads(raw, parse_constant=invalid_constant)
        except (ValueError, UnicodeDecodeError):
            fail("INVALID_JSON", 422)
        if not isinstance(data, dict):
            fail("INVALID_JSON", 422)
        return data

    def bearer(request):
        auth = request.headers.get("authorization", "")
        if not auth.startswith("Bearer ") or not 1 <= len(auth[7:]) <= 4096:
            fail("UNAUTHORIZED", 401)
        return auth[7:]

    def identity(request, svc):
        uid = svc.authenticate(bearer(request))["sub"]
        svc.rate(f"http:{uid}", 180)
        return uid

    async def web_account(request, svc):
        svc.rate(f"web-login:{request.client.host if request.client else 'unknown'}", 20)
        if web_authenticate is None:
            fail("WEB_LOGIN_NOT_CONFIGURED", 503)
        try:
            account = await asyncio.to_thread(web_authenticate, bearer(request))
        except (ValueError, jwt.PyJWTError):
            fail("UNAUTHORIZED", 401)
        return valid_web_account(account)

    def valid_web_account(account):
        if (not isinstance(account, dict) or not isinstance(account.get("subject"), str)
                or not 1 <= len(account["subject"]) <= 128 or not isinstance(account.get("displayName"), str)
                or not 1 <= len(account["displayName"]) <= 50):
            fail("UNAUTHORIZED", 401)
        return account

    @router.get("/status")
    async def status():
        try:
            get_service()
            return {"enabled": True, "protocol": PROTOCOL, "rulesVersion": "territory-v3",
                    "protectionRule": PROTECTION_RULE_DUEL_FIRST_UNPROTECTED,
                    "supportedRulesVersions": ["territory-v2", "territory-v3", "surface-v1"],
                    "topologyProtocols": [TOPOLOGY_ROOM_PROTOCOL_VERSION],
                    "boardHashSchema": _board_validation.CANONICAL_HASH_SCHEMA_VERSION,
                    "rootRulesVersions": ["root-v1", "root-v2"],
                    "roomSettings": True, "undoVoting": True,
                    "mixedPlayerRooms": True, "playerCounts": list(range(2, 16)), "pendingRoomSettings": True,
                    "timedTurns": True,
                    "ladder": ladder.VERSION,
                    "accounts": True, "webLogin": web_authenticate is not None or web_password_authenticate is not None,
                    "accountProfile": True,
                    "accountLinking": web_authenticate is not None or web_password_authenticate is not None,
                    "webAuthMode": web_auth_mode,
                    "passwordLogin": web_auth_mode == "password" and web_password_authenticate is not None}
        except HTTPException:
            return {"enabled": False, "protocol": PROTOCOL}

    @router.post("/login")
    async def login(request: Request):
        svc = get_service()
        svc.rate(f"login:{request.client.host if request.client else 'unknown'}", 20)
        return await svc.login((await body(request)).get("code"))

    @router.post("/login/web")
    async def login_web(request: Request):
        svc = get_service()
        return svc.web_login(await web_account(request, svc))

    @router.post("/login/password-session")
    async def password_session(request: Request):
        if web_auth_mode != "password" or web_password_authenticate is None:
            fail("WEB_LOGIN_NOT_CONFIGURED", 503)
        svc = get_service()
        svc.rate("password-global", 60)
        svc.rate(f"password-ip:{request.client.host if request.client else 'unknown'}", 10)
        data = await body(request)
        if (set(data) != {"username", "password"} or not isinstance(data["username"], str)
                or not 1 <= len(data["username"]) <= 50 or not data["username"].strip()
                or not isinstance(data["password"], str) or not 1 <= len(data["password"]) <= 128):
            fail("INVALID_REQUEST", 422)
        username = data["username"].strip()
        try:
            username_key = hashlib.sha256(username.encode("utf-8")).hexdigest()
            data["password"].encode("utf-8")
        except UnicodeError:
            fail("INVALID_REQUEST", 422)
        svc.rate(f"password-account:{username_key}", 10)
        if password_slots.locked():
            fail("TOO_MANY_REQUESTS", 429)
        await password_slots.acquire()
        verification = asyncio.create_task(asyncio.to_thread(web_password_authenticate, username, data["password"]))

        def release_slot(task):
            password_slots.release()
            if not task.cancelled():
                task.exception()  # Also retrieve errors if the HTTP waiter left.

        verification.add_done_callback(release_slot)
        try:
            # Disconnect/cancellation cannot free a slot while bcrypt still runs.
            account = await asyncio.shield(verification)
        except ValueError:
            fail("UNAUTHORIZED", 401)
        return svc.web_login(valid_web_account(account))

    @router.get("/account")
    async def account(request: Request):
        svc = get_service()
        claims = svc.authenticate(bearer(request))
        svc.rate(f"http:{claims['sub']}", 180)
        return svc.store.profile(claims["sub"], claims["provider"])

    @router.post("/account/profile")
    async def update_profile(request: Request):
        svc = get_service()
        token = bearer(request)
        claims = svc.authenticate(token)
        svc.rate("profile-global", 60)
        svc.rate(f"profile-ip:{request.client.host if request.client else 'unknown'}", 30)
        svc.rate(f"profile:{claims['sub']}", 6)
        data = await body(request, MAX_AVATAR_DATA_URL + 1024)
        if not data or set(data) - {"displayName", "avatarDataUrl"}:
            fail("INVALID_PROFILE", 422)
        if "displayName" in data:
            data["displayName"] = validate_display_name(data["displayName"])
        avatar = None
        if "avatarDataUrl" in data:
            if profile_slots.locked():
                fail("TOO_MANY_REQUESTS", 429)
            await profile_slots.acquire()
            decoding = asyncio.create_task(asyncio.to_thread(decode_avatar, data["avatarDataUrl"]))

            def release_profile_slot(task):
                profile_slots.release()
                if not task.cancelled():
                    task.exception()

            decoding.add_done_callback(release_profile_slot)
            avatar = await asyncio.shield(decoding)
        async with svc.mutation_lock:
            # Decoding yields; a concurrent unlink/deletion may invalidate this
            # session. Never save under an obsolete uid after that transition.
            claims = svc.authenticate(token)
            svc.store.update_profile(claims["sub"], data, avatar)
            result = svc.store.profile(claims["sub"], claims["provider"])
            room = svc.store.active_room(claims["sub"])
        if room is not None:
            await svc.broadcast(room)
        return result

    @router.get("/account/avatar/{uid}/{digest}")
    async def avatar(uid: str, digest: str, request: Request):
        svc = get_service()
        svc.rate(f"avatar:{request.client.host if request.client else 'unknown'}", 180)
        mime, content = svc.store.avatar(uid, digest)
        # Opaque, content-versioned URLs work with image loaders that cannot
        # send Bearer headers. Never expose original metadata or identity IDs.
        return Response(content, media_type=mime, headers={"Cache-Control": "no-store",
                        "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'"})

    @router.post("/account/link-code")
    async def link_code(request: Request):
        svc = get_service()
        if web_auth_mode == "password":
            claims = svc.authenticate(bearer(request))
            if claims["provider"] != "web":
                fail("WEB_IDENTITY_REQUIRED", 403)
            profile = svc.store.profile(claims["sub"], "web")
        else:
            account = await web_account(request, svc)
            session = svc.web_login(account)
            claims = svc.authenticate(session["token"])
            profile = session["account"]
        svc.rate(f"issue-link:{claims['identity']}", 5)
        if profile["linkedWechat"]:
            fail("ACCOUNT_ALREADY_LINKED", 409)
        return svc.store.issue_link_code(claims["identity"])

    @router.post("/account/link")
    async def link(request: Request):
        svc = get_service()
        data = await body(request)
        if set(data) != {"code"}:
            fail("INVALID_REQUEST", 422)
        return await svc.link_account(bearer(request), data["code"])

    @router.post("/account/unlink")
    async def unlink(request: Request):
        svc = get_service()
        data = await body(request)
        if set(data) != {"code"}:
            fail("INVALID_REQUEST", 422)
        return await svc.unlink_account(bearer(request), data["code"])

    @router.post("/rooms")
    async def create(request: Request):
        svc = get_service()
        return await svc.mutate(identity(request, svc), "create", await body(request, 512000), auth_token=bearer(request))

    @router.post("/ranked-ai")
    async def ranked_ai(request: Request):
        svc = get_service()
        return await svc.mutate(identity(request, svc), "create-ai", await body(request), auth_token=bearer(request))

    @router.get("/ladder/{kind}")
    async def leaderboard(kind: str, request: Request, offset: int = 0):
        if kind not in ("ai", "human") or not 0 <= offset <= 10000:
            fail("INVALID_LEADERBOARD", 422)
        svc = get_service()
        uid = identity(request, svc)
        return svc.store.leaderboard(uid, kind, offset)

    @router.post("/account/delete")
    async def delete_account(request: Request):
        svc = get_service()
        # A repeated request with the original valid token can acknowledge an
        # already deleted account after a lost response, without recreating it.
        claims = svc.authenticate(bearer(request), allow_deleted=True)
        if claims["provider"] != "wechat":
            fail("WECHAT_IDENTITY_REQUIRED", 403)
        data = await body(request)
        if set(data) != {"code"}:
            fail("INVALID_REQUEST", 422)
        return await svc.delete_account(claims["sub"], data["code"], claims.get("identity"))

    @router.post("/rooms/join")
    async def join(request: Request):
        svc = get_service()
        data = await body(request)
        return await svc.mutate(identity(request, svc), "join", data, data.get("code"), auth_token=bearer(request))

    @router.get("/rooms/current")
    async def current_room(request: Request):
        svc = get_service()
        room = svc.store.active_room(identity(request, svc))
        if room is None:
            return {"room": None}
        # This deliberately does not replay the game: a client unable to verify
        # an old snapshot must still be able to request a normal departure.
        return {"room": {"code": room["code"], "matchId": room["matchId"],
                         "status": room["status"], "rankedAI": bool(room.get("rankedAI"))}}

    @router.get("/rooms/{code}")
    async def state(code: str, request: Request):
        svc = get_service()
        room = svc.store.room(code)
        result = svc.view(room, identity(request, svc))
        svc.schedule_bot(room)
        return result

    @router.post("/rooms/{code}/{operation}")
    async def mutate(code: str, operation: str, request: Request):
        if operation not in ("ready", "rematch", "leave", "actions", "settings", "undo", "advance-ai"):
            fail("UNKNOWN_OPERATION", 404)
        svc = get_service()
        return await svc.mutate(identity(request, svc), operation, await body(request, 512000 if operation == "settings" else 8192), code, auth_token=bearer(request))

    @router.websocket("/ws")
    async def socket(ws: WebSocket):
        svc, uid, code = None, None, None
        await ws.accept()
        try:
            svc = get_service()
            hello = await asyncio.wait_for(ws.receive_text(), 8)
            if len(hello) > 4096:
                fail("REQUEST_TOO_LARGE", 413)
            data = json.loads(hello)
            if not isinstance(data, dict) or data.get("protocol") != PROTOCOL:
                fail("PROTOCOL_MISMATCH", 400)
            capabilities = data.get("capabilities", [])
            if (not isinstance(capabilities, list) or len(capabilities) > 8
                    or any(not isinstance(item, str) or len(item) > 32 for item in capabilities)):
                fail("PROTOCOL_MISMATCH", 400)
            claims = svc.authenticate(data.get("token"))
            uid, code = claims["sub"], data.get("code")
            svc.rate(f"socket:{uid}", 30)
            room = svc.store.room(code)
            svc.player(room, uid)
            old = svc.connections[code].get(uid)
            svc.connections[code][uid] = ws
            if old and old is not ws:
                await close_socket(old, 4009)
            # Cleanup may have yielded while a newer connection took ownership
            # or the account/room was deleted. Do not send an obsolete snapshot.
            claims = svc.authenticate(data.get("token"))
            if svc.connections.get(code, {}).get(uid) is not ws:
                await close_socket(ws, 4009)
                return
            room = svc.store.room(code)
            initial = {"type": "room", "room": svc.view(room, uid)}
            svc.schedule_bot(room)
            if EMOTE_CAPABILITY in capabilities:
                initial["capabilities"] = [EMOTE_CAPABILITY]
            await send_socket(ws, initial)
            if EMOTE_CAPABILITY in capabilities:
                svc.emote_sockets.add(ws)
            while True:
                message = await asyncio.wait_for(ws.receive_text(), 45)
                # Binding/unbinding revokes the former Web identity even while
                # a transport is already connected.
                claims = svc.authenticate(data.get("token"))
                if len(message) > 256 or claims["exp"] <= time.time():
                    await close_socket(ws, 4001)
                    break
                if svc.connections.get(code, {}).get(uid) is not ws:
                    await close_socket(ws, 4009)
                    break
                if message == '{"type":"ping"}':
                    svc.rate(f"ping:{uid}", 12)
                    await send_socket(ws, {"type": "pong"})
                elif message == '{"type":"sync"}':
                    svc.rate(f"ping:{uid}", 12)
                    room = svc.store.room(code)
                    svc.schedule_bot(room)
                    await send_socket(ws, {"type": "room", "room": svc.view(room, uid)})
                elif ws in svc.emote_sockets:
                    decoded = json.loads(message)
                    if not isinstance(decoded, dict) or decoded.get("type") != "emote":
                        fail("UNKNOWN_MESSAGE", 400)
                    try:
                        await svc.emote(uid, code, ws, decoded)
                    except HTTPException as error:
                        if error.detail not in {"INVALID_EMOTE", "EMOTE_RATE_LIMIT", "TOO_MANY_REQUESTS", "EMOTES_UNAVAILABLE"}:
                            raise
                        # Only opted-in clients receive this new frame. Rejected
                        # emotes must not disconnect or block an ongoing game.
                        await send_socket(ws, {"type": "emote_error", "code":
                            "EMOTE_RATE_LIMIT" if error.detail == "TOO_MANY_REQUESTS" else error.detail})
                else:
                    fail("UNKNOWN_MESSAGE", 400)
        except WebSocketDisconnect:
            pass
        except (HTTPException, asyncio.TimeoutError, ValueError, TypeError, OSError, RuntimeError) as error:
            await close_socket(ws, 4008 if isinstance(error, HTTPException) and error.detail == "ACCOUNT_DELETED" else 4001)
        finally:
            if svc is not None:
                svc.emote_sockets.discard(ws)
            if svc is not None and code in svc.connections and svc.connections[code].get(uid) is ws:
                svc.connections[code].pop(uid, None)
                if not svc.connections[code]:
                    svc.connections.pop(code, None)
    return router

"""Pause only legacy /ws WebSocket upgrades while retaining HTTP and shared rooms."""
import argparse
import hashlib
import ipaddress
import json
import os
from pathlib import Path
import signal
import socket
import stat
import struct
import subprocess
import time

CONFIG = Path('/etc/nginx/conf.d/lifeline.conf')
ARTIFACTS = Path('/home/ubuntu/line-game/.deploy-artifacts')
BEFORE_SHA256 = '4672066678b5d9039a631784ca0911a3e9833ed90fb6f01c014ee06b9d354c33'
MARKER = b'    location / {\n'
PAUSE = b'''    # Temporary legacy upgrade drain; ordinary HTTP remains proxied.
    location = /ws {
        if ($http_upgrade ~* "^websocket$") { return 503; }
        proxy_pass http://127.0.0.1:8000;
        proxy_buffering off;
        proxy_request_buffering off;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }

'''


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def propose(raw):
    if digest(raw) != BEFORE_SHA256 or raw.count(MARKER) != 1 or b'location = /ws' in raw:
        raise ValueError('NGINX_REVIEWED_BASELINE_REQUIRED')
    return raw.replace(MARKER, PAUSE + MARKER, 1)


def safe_path(path, exists=True):
    if not path.is_absolute() or any(item.is_symlink() for item in (path, *path.parents)):
        raise ValueError('ABSOLUTE_UNLINKED_PATH_REQUIRED')
    return path.resolve(strict=exists)


def write_private(path, raw):
    with path.open('xb') as handle:
        os.fchmod(handle.fileno(), 0o600)
        handle.write(raw)
        handle.flush()
        os.fsync(handle.fileno())


def replace_config(raw):
    info = CONFIG.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
        raise ValueError('ORDINARY_CONFIG_REQUIRED')
    staged = CONFIG.with_name(CONFIG.name + '.feedback-ws-drain-tmp')
    with staged.open('xb') as handle:
        os.fchmod(handle.fileno(), stat.S_IMODE(info.st_mode))
        os.fchown(handle.fileno(), info.st_uid, info.st_gid)
        handle.write(raw)
        handle.flush()
        os.fsync(handle.fileno())
    os.replace(staged, CONFIG)


def reload_nginx():
    subprocess.run(['nginx', '-t'], check=True, capture_output=True, timeout=20)
    subprocess.run(['systemctl', 'reload', 'nginx'], check=True, capture_output=True, timeout=30)


def parse_diag_record(payload):
    # Linux inet_diag_msg is 72 bytes. Request TCP_INFO through inet_diag, so
    # zero counters are explicit fields rather than ss's omitted text values.
    if len(payload) < 72 or payload[0] not in (2, 10) or payload[1] != 1:
        raise ValueError('TCP_DIAG_INVALID_SOCKET_RECORD')
    if struct.unpack_from('!H', payload, 4)[0] != 8000:
        return None
    family = socket.AF_INET if payload[0] == 2 else socket.AF_INET6
    peer = socket.inet_ntop(family, payload[24:28] if payload[0] == 2 else payload[24:40])
    info, offset = None, 72
    while offset < len(payload):
        if len(payload) - offset < 4:
            raise ValueError('TCP_DIAG_TRUNCATED_ATTRIBUTE')
        length, kind = struct.unpack_from('=HH', payload, offset)
        if length < 4 or offset + length > len(payload):
            raise ValueError('TCP_DIAG_INVALID_ATTRIBUTE_LENGTH')
        if kind & 0x3fff == 2:  # INET_DIAG_INFO
            if info is not None:
                raise ValueError('TCP_DIAG_DUPLICATE_INFO')
            info = payload[offset + 4:offset + length]
        offset += (length + 3) & ~3
    if offset != len(payload):
        raise ValueError('TCP_DIAG_ATTRIBUTE_PADDING')
    # tcp_info's stable Linux UAPI places these uint64 fields at 128 and 200.
    # Older/short records retain unknown counters and therefore block stopping.
    received = struct.unpack_from('=Q', info, 128)[0] if info is not None and len(info) >= 208 else None
    sent = struct.unpack_from('=Q', info, 200)[0] if info is not None and len(info) >= 208 else None
    return {'peer': peer, 'received': received, 'sent': sent}


def read_diag_connections(family):
    records, sequence = [], 1
    request = struct.pack('=BBBBI', family, socket.IPPROTO_TCP, 2, 0, 1 << 1) + bytes(48)
    header = struct.pack('=IHHII', 16 + len(request), 20, 0x301, sequence, 0)
    with socket.socket(socket.AF_NETLINK, socket.SOCK_RAW, 4) as channel:
        channel.settimeout(10)
        channel.bind((0, 0))
        channel.sendto(header + request, (0, 0))
        while True:
            raw, _, flags, sender = channel.recvmsg(1024 * 1024)
            if sender[0] != 0 or flags & socket.MSG_TRUNC:
                raise ValueError('TCP_DIAG_INCOMPLETE_KERNEL_RESPONSE')
            offset = 0
            while offset < len(raw):
                if len(raw) - offset < 16:
                    raise ValueError('TCP_DIAG_TRUNCATED_MESSAGE')
                length, kind, message_flags, reply_sequence, _ = struct.unpack_from('=IHHII', raw, offset)
                if length < 16 or offset + length > len(raw) or reply_sequence != sequence or message_flags & 0x10:
                    raise ValueError('TCP_DIAG_INVALID_OR_INTERRUPTED_DUMP')
                payload = raw[offset + 16:offset + length]
                if kind in (2, 3):  # NLMSG_ERROR / NLMSG_DONE
                    if len(payload) < 4 or struct.unpack_from('=i', payload)[0] != 0:
                        raise ValueError('TCP_DIAG_KERNEL_ERROR')
                    if kind == 3:
                        return records
                elif kind == 20:  # SOCK_DIAG_BY_FAMILY
                    record = parse_diag_record(payload)
                    if record is not None:
                        records.append(record)
                else:
                    raise ValueError('TCP_DIAG_UNKNOWN_MESSAGE')
                offset += (length + 3) & ~3
            if offset != len(raw):
                raise ValueError('TCP_DIAG_MESSAGE_PADDING')


def summarize_connections(records):
    inert, unknown = 0, 0
    for record in records:
        address = ipaddress.ip_address(record['peer'])
        if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped:
            address = address.ipv4_mapped
        unknown += record['received'] is None or record['sent'] is None
        inert += address.is_global and record['received'] == 0 and record['sent'] == 0
    return {'established8000': len(records), 'active8000': len(records) - inert,
        'inertPublicTcp': inert, 'unknownTcpCounters': unknown}


def connection_snapshot():
    return summarize_connections(read_diag_connections(socket.AF_INET) + read_diag_connections(socket.AF_INET6))


def restore(directory):
    receipt = json.loads((directory / 'drain.json').read_text())
    before = (directory / 'nginx-before.conf').read_bytes()
    after = propose(before)
    if (receipt.get('beforeSha256') != digest(before) or receipt.get('afterSha256') != digest(after)
        or receipt.get('config') != str(CONFIG)):
        raise ValueError('DRAIN_RECEIPT_OR_BACKUP_DRIFT')
    current = CONFIG.read_bytes()
    if current not in (before, after):
        raise ValueError('REFUSE_OVERWRITE_CONCURRENT_NGINX_CONFIG')
    if current != before:
        replace_config(before)
    reload_nginx()
    if CONFIG.read_bytes() != before:
        raise ValueError('NGINX_RESTORE_DRIFT')
    receipt.update(status='RESTORED_ORIGINAL_UPGRADE_ENTRY', restoredAtEpoch=time.time())
    (directory / 'drain.json').write_text(json.dumps(receipt, indent=2) + '\n')
    return receipt


def pause(directory):
    before = CONFIG.read_bytes()
    after = propose(before)
    directory.mkdir(mode=0o700, exist_ok=False)
    write_private(directory / 'nginx-before.conf', before)
    receipt = {'status': 'PLANNED', 'config': str(CONFIG), 'beforeSha256': digest(before),
        'afterSha256': digest(after), 'recordedAtEpoch': time.time()}
    write_private(directory / 'drain.json', (json.dumps(receipt, indent=2) + '\n').encode())
    try:
        if CONFIG.read_bytes() != before:
            raise ValueError('NGINX_CHANGED_BEFORE_DRAIN')
        replace_config(after)
        reload_nginx()
        if CONFIG.read_bytes() != after:
            raise ValueError('NGINX_CHANGED_AFTER_DRAIN')
        receipt.update(status='LEGACY_WS_UPGRADES_PAUSED', connectionSnapshot=connection_snapshot())
        (directory / 'drain.json').write_text(json.dumps(receipt, indent=2) + '\n')
        return receipt
    except BaseException:
        restore(directory)
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=('plan', 'pause', 'restore', 'connections'))
    parser.add_argument('--config', type=Path, default=CONFIG)
    parser.add_argument('--run-dir', type=Path)
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    if args.command == 'plan':
        before = args.config.read_bytes()
        after = propose(before)
        if args.output:
            with args.output.open('xb') as handle:
                handle.write(after)
        print(json.dumps({'status': 'PLANNED_LOCAL_ONLY', 'beforeSha256': digest(before), 'afterSha256': digest(after)}))
        return
    if os.geteuid() != 0 or args.config != CONFIG:
        raise ValueError('ROOT_AND_EXACT_CONFIG_REQUIRED')
    for sig in (signal.SIGTERM, signal.SIGHUP, signal.SIGINT):
        signal.signal(sig, lambda *_: (_ for _ in ()).throw(KeyboardInterrupt()))
    safe_path(CONFIG)
    if args.command == 'connections':
        print(json.dumps(connection_snapshot()))
        return
    directory = safe_path(args.run_dir, exists=args.command == 'restore')
    directory.relative_to(safe_path(ARTIFACTS))
    result = pause(directory) if args.command == 'pause' else restore(directory)
    print(json.dumps(result))


if __name__ == '__main__':
    main()

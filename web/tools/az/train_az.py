"""LIFELINE AZ-v1 trainer: relational policy / value / score / ownership network.

Mirrors web/tools/az/az-net.mjs (AzNet forward) exactly; exports base64 float32
weights the JS search loads. Resumable: checkpoint holds model, optimizer, step,
torch/numpy/python RNG state and the frozen config; a restart continues from it.

Usage:
  python train_az.py --shards D1,D2 --out-dir OUT --steps 4000 [--init WEIGHTS.json]
  python train_az.py --export-random OUT.json --H 64 --L 4     (parity fixtures)
"""
import argparse
import base64
import hashlib
import json
import os
import random
import sys
import time

import numpy as np
import torch
from torch import nn
import torch.nn.functional as Fn

SCHEMA = 'lifeline-az-net-v1'


class AzNet(nn.Module):
    def __init__(self, H=64, L=4, F=20, G=12, R=5):
        super().__init__()
        self.H, self.L, self.F, self.G, self.R = H, L, F, G, R
        self.inp = nn.Linear(F + G, H)
        self.layers = nn.ModuleList([nn.Linear((2 + R) * H, H) for _ in range(L)])
        self.pol1 = nn.Linear(3 * H, H)
        self.pol2 = nn.Linear(H, 1)
        self.pass1 = nn.Linear(2 * H + G, H)
        self.pass2 = nn.Linear(H, 1)
        self.val1 = nn.Linear(2 * H + G, H)
        self.val2 = nn.Linear(H, 1)
        self.score2 = nn.Linear(H, 1)
        self.own = nn.Linear(H, 1)

    def forward(self, nodes, glob, adj):
        # nodes [B,n,F], glob [B,G], adj [B,R,n,n] row-normalized (zero rows for isolated nodes)
        B, n, _ = nodes.shape
        x = torch.cat((nodes, glob[:, None, :].expand(B, n, self.G)), dim=-1)
        h = torch.relu(self.inp(x))
        for layer in self.layers:
            msgs = [torch.matmul(adj[:, r], h) for r in range(self.R)]
            g = h.mean(dim=1, keepdim=True).expand(B, n, self.H)
            h = h + torch.relu(layer(torch.cat([h] + msgs + [g], dim=-1)))
        mean, mx = h.mean(dim=1), h.max(dim=1).values
        point = self.pol2(torch.relu(self.pol1(torch.cat((h, mean[:, None].expand_as(h), mx[:, None].expand_as(h)), -1)))).squeeze(-1)
        pooled = torch.cat((mean, mx, glob), dim=-1)
        pas = self.pass2(torch.relu(self.pass1(pooled)))
        vh = torch.relu(self.val1(pooled))
        value = torch.tanh(self.val2(vh)).squeeze(-1)
        score = self.score2(vh).squeeze(-1)
        own = torch.tanh(self.own(h)).squeeze(-1)
        return torch.cat((point, pas), dim=1), value, score, own


def export_doc(model, label, extra=None):
    tensors = {}
    for name, t in model.state_dict().items():
        arr = t.detach().cpu().contiguous().numpy().astype('<f4')
        tensors[name] = base64.b64encode(arr.tobytes()).decode('ascii')
    doc = {'schema': SCHEMA, 'H': model.H, 'L': model.L, 'F': model.F, 'G': model.G, 'R': model.R,
           'tensors': tensors, 'label': label}
    if extra:
        doc['training'] = extra
    return doc


def load_doc(model, doc):
    assert doc['schema'] == SCHEMA and doc['H'] == model.H and doc['L'] == model.L
    state = {}
    for name, t in model.state_dict().items():
        arr = np.frombuffer(base64.b64decode(doc['tensors'][name]), dtype='<f4').reshape(tuple(t.shape))
        state[name] = torch.from_numpy(arr.copy())
    model.load_state_dict(state, strict=True)


def write_json_atomic(path, obj):
    tmp = f'{path}.tmp-{os.getpid()}'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(obj, f, separators=(',', ':'))
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)


class Data:
    def __init__(self, shard_dirs):
        parts = []
        for d in shard_dirs:
            meta = json.load(open(os.path.join(d, 'meta.json'), encoding='utf-8'))
            assert meta['schema'] == 'az-shard-v1'
            c, n, F = meta['count'], meta['n'], meta['F']
            rd = lambda name, dt: np.fromfile(os.path.join(d, name), dtype=dt)
            parts.append(dict(meta=meta, nodes=rd('nodes.u8', np.uint8).reshape(c, n, F), glob=rd('glob.f32', '<f4').reshape(c, -1),
                              rel=rd('rel.u8', np.uint8).reshape(-1, 3), rel_off=rd('rel_off.u32', '<u4').astype(np.int64),
                              pol=rd('pol.f32', '<f4').reshape(c, n + 1), has_pol=rd('has_pol.u8', np.uint8),
                              z=rd('z.f32', '<f4'), score=rd('score.f32', '<f4'), own=rd('own.i8', np.int8).reshape(c, n),
                              game=rd('game.u32', '<u4').astype(np.int64)))
        self.meta = parts[0]['meta']
        self.n, self.F, self.G, self.R = self.meta['n'], self.meta['F'], self.meta['G'], self.meta['R']
        cat = lambda k: np.concatenate([p[k] for p in parts])
        self.nodes, self.glob, self.pol, self.has_pol = cat('nodes'), cat('glob'), cat('pol'), cat('has_pol')
        self.z, self.score, self.own = cat('z'), cat('score'), cat('own')
        # Global relation triples with per-sample offsets; unique game ids across shards.
        rels, offs, games, base_rel, base_game = [], [], [], 0, 0
        for p in parts:
            rels.append(p['rel'])
            offs.append(p['rel_off'][:-1] + base_rel)
            games.append(p['game'] + base_game)
            base_rel += len(p['rel'])
            base_game += int(p['game'].max()) + 1 if len(p['game']) else 0
        self.rel = np.concatenate(rels) if rels else np.zeros((0, 3), np.uint8)
        self.rel_start = np.concatenate(offs)
        ends = []
        for p in parts:
            ends.append(p['rel_off'][1:])
        self.rel_end = np.concatenate([e + s for e, s in zip(ends, np.cumsum([0] + [len(p['rel']) for p in parts[:-1]]))])
        self.game = np.concatenate(games)
        self.count = len(self.z)
        geo = np.array(self.meta['geo'], dtype=np.int64).reshape(-1, 2)
        A = np.zeros((self.n, self.n), np.float32)
        A[geo[:, 0], geo[:, 1]] = 1
        A[geo[:, 1], geo[:, 0]] = 1
        self.geo = A / np.maximum(A.sum(1, keepdims=True), 1)

    def split(self, val_frac, seed):
        games = np.unique(self.game)
        rng = np.random.default_rng(seed)
        val_games = set(rng.choice(games, size=max(1, int(len(games) * val_frac)), replace=False).tolist()) if len(games) > 1 else set()
        is_val = np.array([g in val_games for g in self.game])
        return np.where(~is_val)[0], np.where(is_val)[0]

    def batch(self, idx, device):
        B, n, R = len(idx), self.n, self.R
        adj = np.zeros((B, R, n, n), np.float32)
        adj[:, 0] = self.geo
        for b, i in enumerate(idx):
            t = self.rel[self.rel_start[i]:self.rel_end[i]]
            if len(t):
                r, a, c = t[:, 0].astype(np.int64), t[:, 1].astype(np.int64), t[:, 2].astype(np.int64)
                adj[b, r, a, c] = 1
                adj[b, r, c, a] = 1
        deg = adj[:, 1:].sum(-1, keepdims=True)
        adj[:, 1:] = adj[:, 1:] / np.maximum(deg, 1)
        T = lambda x, dt=torch.float32: torch.from_numpy(np.ascontiguousarray(x)).to(device=device, dtype=dt)
        return dict(nodes=T(self.nodes[idx].astype(np.float32) / 255.0), glob=T(self.glob[idx]), adj=T(adj),
                    pol=T(self.pol[idx]), has_pol=T(self.has_pol[idx]), z=T(self.z[idx]), score=T(self.score[idx]),
                    own=T(self.own[idx].astype(np.float32)))


WEIGHTS = dict(policy=1.0, value=1.5, score=0.5, own=1.0)


def losses(model, b):
    logits, value, score, own = model(b['nodes'], b['glob'], b['adj'])
    logp = torch.log_softmax(logits, dim=1)
    pol_each = -(b['pol'] * logp).sum(1)
    npol = b['has_pol'].sum()
    pol = (pol_each * b['has_pol']).sum() / torch.clamp(npol, min=1)
    val = Fn.mse_loss(value, b['z'])
    sc = Fn.smooth_l1_loss(score, b['score'])
    ow = Fn.mse_loss(own, b['own'])
    total = WEIGHTS['policy'] * pol + WEIGHTS['value'] * val + WEIGHTS['score'] * sc + WEIGHTS['own'] * ow
    return total, dict(policy=pol.item(), value=val.item(), score=sc.item(), own=ow.item(), total=total.item(),
                       sign_acc=((value * b['z']) > 0).float().mean().item())


@torch.no_grad()
def evaluate(model, data, idx, device, bs=512):
    model.eval()
    agg, count = {}, 0
    for k in range(0, len(idx), bs):
        sel = idx[k:k + bs]
        _, m = losses(model, data.batch(sel, device))
        for key, v in m.items():
            agg[key] = agg.get(key, 0.0) + v * len(sel)
        count += len(sel)
    model.train()
    out = {k: v / max(count, 1) for k, v in agg.items()}
    zz = data.z[idx]
    out['value_const_baseline'] = float(np.mean((zz - zz.mean()) ** 2)) if len(zz) else None
    out['samples'] = int(count)
    return out


def train(args):
    device = torch.device(args.device)
    os.makedirs(args.out_dir, exist_ok=True)
    ckpt_path = os.path.join(args.out_dir, 'checkpoint.pt')
    shards = [s for s in args.shards.split(',') if s]
    config = dict(shards=shards, steps=args.steps, batch=args.batch, lr=args.lr, wd=args.wd, H=args.H, L=args.L,
                  seed=args.seed, val_frac=args.val_frac, init=args.init, weights=WEIGHTS)
    data = Data(shards)
    train_idx, val_idx = data.split(args.val_frac, args.seed)
    model = AzNet(args.H, args.L, data.F, data.G, data.R).to(device)
    opt = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=args.wd)
    step, history = 0, []
    if os.path.exists(ckpt_path):
        ck = torch.load(ckpt_path, map_location=device, weights_only=False)
        if ck['config'] != config:
            raise SystemExit('Checkpoint config differs from requested config; refusing to mix runs')
        model.load_state_dict(ck['model'])
        opt.load_state_dict(ck['opt'])
        step, history = ck['step'], ck['history']
        torch.set_rng_state(ck['torch_rng'])
        if torch.cuda.is_available() and ck.get('cuda_rng') is not None:
            torch.cuda.set_rng_state_all(ck['cuda_rng'])
        np_rng = np.random.default_rng()
        np_rng.bit_generator.state = ck['np_rng']
        random.setstate(ck['py_rng'])
        print(json.dumps({'resumed_step': step}), flush=True)
    else:
        torch.manual_seed(args.seed)
        random.seed(args.seed)
        np_rng = np.random.default_rng(args.seed)
        if args.init:
            load_doc(model, json.load(open(args.init, encoding='utf-8')))
    sched_lr = lambda s: args.lr * (0.1 + 0.9 * 0.5 * (1 + np.cos(np.pi * min(1.0, s / max(1, args.steps)))))
    t0, last = time.time(), {}
    while step < args.steps:
        for gparam in opt.param_groups:
            gparam['lr'] = sched_lr(step)
        sel = np_rng.choice(train_idx, size=min(args.batch, len(train_idx)), replace=len(train_idx) < args.batch)
        b = data.batch(sel, device)
        total, last = losses(model, b)
        opt.zero_grad(set_to_none=True)
        total.backward()
        nn.utils.clip_grad_norm_(model.parameters(), 5.0)
        opt.step()
        step += 1
        if step % args.log_every == 0 or step == args.steps:
            row = {'step': step, 'train': last, 'lr': sched_lr(step), 'elapsed': round(time.time() - t0, 1)}
            if len(val_idx) and (step % (args.log_every * 4) == 0 or step == args.steps):
                row['val'] = evaluate(model, data, val_idx, device)
            history.append(row)
            print(json.dumps(row), flush=True)
        if step % args.ckpt_every == 0 or step == args.steps:
            tmp = ckpt_path + '.tmp'
            torch.save({'config': config, 'model': model.state_dict(), 'opt': opt.state_dict(), 'step': step,
                        'history': history, 'torch_rng': torch.get_rng_state(),
                        'cuda_rng': torch.cuda.get_rng_state_all() if torch.cuda.is_available() else None,
                        'np_rng': np_rng.bit_generator.state, 'py_rng': random.getstate()}, tmp)
            os.replace(tmp, ckpt_path)
    final_val = evaluate(model, data, val_idx, device) if len(val_idx) else None
    receipt = {'config': config, 'samples': data.count, 'train_samples': int(len(train_idx)), 'val_samples': int(len(val_idx)),
               'policy_samples': int(data.has_pol.sum()), 'final_train': last, 'final_val': final_val, 'steps': step}
    doc = export_doc(model.cpu(), f'az-{os.path.basename(os.path.normpath(args.out_dir))}', receipt)
    raw = json.dumps(doc, separators=(',', ':')).encode('utf-8')
    with open(os.path.join(args.out_dir, 'weights.json.tmp'), 'wb') as f:
        f.write(raw)
        f.flush()
        os.fsync(f.fileno())
    os.replace(os.path.join(args.out_dir, 'weights.json.tmp'), os.path.join(args.out_dir, 'weights.json'))
    receipt['weights_sha256'] = hashlib.sha256(raw).hexdigest()
    write_json_atomic(os.path.join(args.out_dir, 'receipt.json'), receipt)
    print(json.dumps({'done': True, 'weights_sha256': receipt['weights_sha256'], 'final_val': final_val}), flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--shards', default='')
    ap.add_argument('--out-dir')
    ap.add_argument('--steps', type=int, default=3000)
    ap.add_argument('--batch', type=int, default=256)
    ap.add_argument('--lr', type=float, default=1e-3)
    ap.add_argument('--wd', type=float, default=1e-4)
    ap.add_argument('--H', type=int, default=64)
    ap.add_argument('--L', type=int, default=4)
    ap.add_argument('--seed', type=int, default=1)
    ap.add_argument('--val-frac', type=float, default=0.05)
    ap.add_argument('--init', default=None)
    ap.add_argument('--device', default='cuda' if torch.cuda.is_available() else 'cpu')
    ap.add_argument('--log-every', type=int, default=100)
    ap.add_argument('--ckpt-every', type=int, default=500)
    ap.add_argument('--export-random', default=None)
    ap.add_argument('--parity', default=None, help='JSON fixture: run forward on given samples and print outputs')
    args = ap.parse_args()
    if args.export_random:
        torch.manual_seed(args.seed)
        model = AzNet(args.H, args.L)
        with torch.no_grad():
            for p in model.parameters():
                p.add_(torch.randn_like(p) * 0.05)
        doc = export_doc(model, f'random-{args.seed}')
        open(args.export_random, 'w', encoding='utf-8').write(json.dumps(doc))
        return
    if args.parity:
        fx = json.load(open(args.parity, encoding='utf-8'))
        doc = json.load(open(fx['weights'], encoding='utf-8'))
        model = AzNet(doc['H'], doc['L'])
        load_doc(model, doc)
        model.eval()
        out = []
        for s in fx['samples']:
            n = s['n']
            nodes = torch.tensor(np.floor(np.clip(np.array(s["nodes"], np.float64), 0, 1) * 255 + 0.5) / 255, dtype=torch.float32).reshape(1, n, -1)
            glob = torch.tensor(s['glob'], dtype=torch.float32)[None]
            A = np.zeros((1, 5, n, n), np.float32)
            for r, pairs in enumerate(s['relations']):
                for k in range(0, len(pairs), 2):
                    A[0, r, pairs[k], pairs[k + 1]] = 1
                    A[0, r, pairs[k + 1], pairs[k]] = 1
            A = A / np.maximum(A.sum(-1, keepdims=True), 1)
            with torch.no_grad():
                logits, value, score, own = model(nodes, glob, torch.tensor(A))
            out.append({'logits': logits[0].tolist(), 'value': float(value[0]), 'score': float(score[0]), 'own': own[0].tolist()})
        print(json.dumps(out))
        return
    train(args)


if __name__ == '__main__':
    main()

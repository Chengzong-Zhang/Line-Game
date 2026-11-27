"""Run the real CUDA interruption harness against the verified-parent adapter."""
from __future__ import annotations
import argparse
import importlib.util
import os
from pathlib import Path
import subprocess
import sys

from neural_posttraining_core import ROOT, file_hash


def module(name, filename):
    loader = importlib.util.spec_from_file_location(name, ROOT / "web/tools" / filename)
    value = importlib.util.module_from_spec(loader)
    loader.loader.exec_module(value)
    return value


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--parent-output", type=Path, required=True)
    parser.add_argument("--parent-verification", type=Path, required=True)
    parser.add_argument("--device", choices=["cpu", "cuda"], default="cuda")
    args = parser.parse_args()
    refine = module("refine", "train-multiplayer-refine.py")
    recovery = module("recovery_harness", "verify-multiplayer-training-recovery.py")
    provider, files = refine.parent_provider(args.parent_output.resolve(), args.parent_verification.resolve())
    parent = next(s for s in provider()[0] if s["id"] == "multiplayer-ultimate-v1")
    recovery.available_models = lambda: ([parent], {})
    recovery.SCRIPT = ROOT / "web/tools/train-multiplayer-refine.py"
    os.environ["LIFELINE_MP_PARENT_OUTPUT"] = str(args.parent_output.resolve())
    os.environ["LIFELINE_MP_PARENT_VERIFICATION"] = str(args.parent_verification.resolve())
    sys.argv = [str(Path(__file__)), "--root", str(args.root.resolve()), "--device", args.device]
    recovery.main()
    report = recovery.training.sealed(args.root.resolve() / "recovery-report.json")
    report.update(parent_asset_sha256=parent["asset_sha256"], parent_artifacts={str(p): file_hash(p) for p in files},
                  reused_harness_sha256=file_hash(ROOT / "web/tools/verify-multiplayer-training-recovery.py"),
                  verification_command=subprocess.list2cmdline([sys.executable, "-B", str(Path(__file__).resolve()),
                    "--root", str(args.root.resolve()), "--parent-output", str(args.parent_output.resolve()),
                    "--parent-verification", str(args.parent_verification.resolve()), "--device", args.device]))
    recovery.training.atomic_json(args.root.resolve() / "refinement-recovery-report.json", report)


if __name__ == "__main__":
    main()

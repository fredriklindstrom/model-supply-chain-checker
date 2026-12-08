"""MLX reviewer worker: Qwen 3.8 27B MLX 4-bit, in process, JSON lines over stdin/stdout.

stdin:  {"messages": [...], "max_tokens": 96}
stdout: {"ready": true, "meta": {...}} once, then {"text": "...", "prompt_tokens": N, ...} per request.

Every request is a fresh generation: no prompt cache is kept between requests (the MLX equivalent of
llama-server's cache_prompt: false). Greedy decoding (temperature 0), thinking off.
The snapshot must be the pinned revision; each weights file is hashed and compared with the sha256 that
Hugging Face recorded for it (the blob name). Repos that ask to import their own code are refused.
Based on ~/p-and-r/nov17-bench/bench/runners/mlx_worker.py.
"""
import hashlib
import json
import os
import sys
import time

os.environ["HF_HUB_OFFLINE"] = "1"

import mlx.core as mx  # noqa: E402
from mlx_lm import load, stream_generate  # noqa: E402
from mlx_lm.sample_utils import make_sampler  # noqa: E402

HUB = os.environ.get("HF_HUB_CACHE", os.path.expanduser("~/.cache/huggingface/hub"))
REPO = os.environ.get("XCHECK_MLX_REPO", "lmstudio-community/Qwen3.8-27B-MLX-4bit")
REV = os.environ.get("XCHECK_MLX_REV", "6067b15cf581666a4aecf6af3afaba4bb5efc20c")


def out(o):
    sys.stdout.write(json.dumps(o) + "\n")
    sys.stdout.flush()


def sha256_file(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 24), b""):
            h.update(b)
    return h.hexdigest()


def main():
    snap = os.path.join(HUB, "models--" + REPO.replace("/", "--"), "snapshots", REV)
    if not os.path.isdir(snap):
        sys.exit(f"mlx_reviewer: {REPO}@{REV} is not in the local cache; nothing is downloaded")
    names = os.listdir(snap)
    if any(n.endswith((".bin", ".pt", ".pth", ".pkl", ".ckpt")) or n.endswith(".py") for n in names):
        sys.exit("mlx_reviewer: pickle or Python file in the snapshot; refusing")
    cfg = json.load(open(os.path.join(snap, "config.json")))
    nested = [cfg] + [v for v in cfg.values() if isinstance(v, dict)]
    if any(("model_file" in c and c["model_file"]) or "auto_map" in c for c in nested):
        sys.exit("mlx_reviewer: config.json asks to import repository code; refusing")
    t0 = time.perf_counter()
    hashes = {}
    for n in sorted(names):
        if n.endswith(".safetensors"):
            p = os.path.join(snap, n)
            want = os.path.basename(os.readlink(p))  # first symlink = HF blob name = sha256; realpath would follow into the shared store and its file name
            got = sha256_file(p)
            if got != want:
                sys.exit(f"mlx_reviewer: {n} sha256 {got} != recorded {want}")
            hashes[n] = got
    verify_s = round(time.perf_counter() - t0, 1)
    import importlib.metadata as md
    t0 = time.perf_counter()
    model, tok = load(snap, tokenizer_config={"trust_remote_code": False}, model_config={"model_file": None})
    mx.random.seed(1234)
    sampler = make_sampler(temp=0.0)
    out({"ready": True, "meta": {"repo": REPO, "revision": REV, "weights_sha256": hashes, "verify_s": verify_s,
                                  "load_s": round(time.perf_counter() - t0, 1),
                                  "mlx_lm": md.version("mlx-lm"), "mlx": md.version("mlx"),
                                  "sampling": {"temperature": 0, "prompt_cache": "none (fresh per request)", "enable_thinking": False}}})
    for line in sys.stdin:
        if not line.strip():
            continue
        req = json.loads(line)
        ids = tok.apply_chat_template(req["messages"], add_generation_prompt=True, enable_thinking=False)
        mx.reset_peak_memory()
        t_start = time.perf_counter()
        text, last, n = [], None, 0
        for r in stream_generate(model, tok, ids, max_tokens=req.get("max_tokens", 96), sampler=sampler):
            text.append(r.text)
            last, n = r, r.generation_tokens
            if "\n" in r.text and n > 2:
                break  # the verdict is one line
        wall = time.perf_counter() - t_start
        out({"text": "".join(text), "prompt_tokens": last.prompt_tokens if last else None, "output_tokens": n,
             "prompt_tps": round(last.prompt_tps, 1) if last else None, "generation_tps": round(last.generation_tps, 1) if last else None,
             "peak_mem_gb": round(mx.get_peak_memory() / 1e9, 2), "wall_s": round(wall, 3),
             "prompt_sha256": hashlib.sha256(json.dumps(ids).encode()).hexdigest()})


if __name__ == "__main__":
    main()

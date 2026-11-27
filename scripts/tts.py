#!/usr/bin/env python3
"""
Generates narration and word-level timings for every text.

Reads content/build/<lang>/tts-manifest.json (produced by `npm run content:build`)
for every live course, so this script never tokenizes anything itself — the
TypeScript tokenizer is the single authority on what counts as a word, and this
only has to agree with it. Each manifest carries its course's voice and rate,
from content/<lang>/language.json.

Writes:
  public/audio/<lang>/<id>.mp3     the narration
  content/<lang>/audio/<id>.json   voice, rate, duration, starts[], bodyHash

Idempotent: skips any text whose sidecar already matches the current prose and voice.
Usage:  python scripts/tts.py [--lang <id>] [--force] [--only <text-id>] [--voice <name>] [--rate <pct>]
"""
from __future__ import annotations
import argparse, asyncio, json, sys
from pathlib import Path

try:
    import edge_tts
except ImportError:
    sys.exit("edge-tts is not installed.  python3 -m venv .venv && .venv/bin/pip install -r requirements.txt")

ROOT = Path(__file__).resolve().parent.parent
BUILD = ROOT / "content" / "build"

TICKS_PER_SECOND = 10_000_000  # edge-tts reports offsets in 100-nanosecond ticks


async def synth(body: str, voice: str, rate: str):
    """Return (mp3 bytes, [{text,start,dur}]).

    boundary="WordBoundary" is essential — the default is SentenceBoundary,
    which yields no per-word timings and silently breaks karaoke highlighting.
    """
    comm = edge_tts.Communicate(body, voice, rate=rate, boundary="WordBoundary")
    audio = bytearray()
    events = []
    async for chunk in comm.stream():
        if chunk["type"] == "audio":
            audio.extend(chunk["data"])
        elif chunk["type"] == "WordBoundary":
            events.append({
                "text": chunk["text"],
                "start": chunk["offset"] / TICKS_PER_SECOND,
                "dur": chunk["duration"] / TICKS_PER_SECOND,
            })
    return bytes(audio), events


def is_han(c: str) -> bool:
    """Han characters and 〇 — the same set the TypeScript tokenizer calls words."""
    o = ord(c)
    return c == "〇" or 0x4E00 <= o <= 0x9FFF or 0x3400 <= o <= 0x4DBF or 0x20000 <= o <= 0x3134F or 0xF900 <= o <= 0xFAFF


def align_by_chars(words: list[str], events: list[dict]) -> tuple[list[float] | None, str]:
    """Word start times for a text the voice segments its own way (Chinese).

    The voice reports pieces like "我是中国人" or "小 | 张都" that need not
    match the written words, and can even straddle a boundary between two of
    them. So both sides are reduced to characters: each character gets a time,
    spread evenly across the piece that contains it, and each written word
    starts when its first character does.

    The safety net is as strict as the Spanish word count: the characters the
    voice reports, joined, must equal the text's characters exactly, or no
    timings are produced at all.
    """
    char_times: list[float] = []
    spoken = []
    for e in events:
        piece = [c for c in e["text"] if is_han(c)]
        for k, c in enumerate(piece):
            char_times.append(e["start"] + e["dur"] * k / len(piece))
            spoken.append(c)
    written = [c for w in words for c in w]
    if spoken != written:
        return None, report_char_drift(written, spoken)

    starts, at = [], 0
    for w in words:
        starts.append(round(char_times[at], 3))
        at += len(w)
    return starts, ""


def report_char_drift(written: list[str], spoken: list[str]) -> str:
    """Show where the spoken characters stopped matching the written ones."""
    i = next((k for k in range(max(len(written), len(spoken)))
              if k >= len(written) or k >= len(spoken) or written[k] != spoken[k]), 0)
    lo = max(0, i - 6)
    return (f"{len(spoken)} spoken characters for {len(written)} written.\n"
            f"    written: …{''.join(written[lo:i + 6])}…\n"
            f"    spoken:  …{''.join(spoken[lo:i + 6])}…\n"
            f"    first difference at character {i}. Most often a digit or a Latin letter, which the checker refuses.")


def report_drift(text_id: str, words: list[str], events: list[dict]) -> str:
    """Explain exactly where the spoken sequence stopped matching the written one."""
    lines = [
        f"{text_id}: {len(events)} spoken words for {len(words)} written words.",
        "  The 1:1 mapping broke, so timings cannot be trusted. Divergence:",
    ]
    for i in range(max(len(words), len(events))):
        w = words[i] if i < len(words) else "—"
        e = events[i]["text"] if i < len(events) else "—"
        if w.strip("¿¡.,;:…\"'()").lower() != e.lower():
            lo = max(0, i - 2)
            for k in range(lo, min(max(len(words), len(events)), i + 3)):
                ww = words[k] if k < len(words) else "—"
                ee = events[k]["text"] if k < len(events) else "—"
                mark = "  <-- here" if k == i else ""
                lines.append(f"    [{k:>3}] written={ww!r:<16} spoken={ee!r}{mark}")
            break
    lines.append("  Most often a numeral: write numbers as words (\"veinticinco\", not \"25\").")
    return "\n".join(lines)


async def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true", help="regenerate even if audio is current")
    ap.add_argument("--only", help="a single text id")
    ap.add_argument("--lang", help="a single course, e.g. es")
    ap.add_argument("--voice", help="override the course's voice from language.json")
    ap.add_argument("--rate", help="override the course's rate from language.json")
    args = ap.parse_args()

    manifests = sorted(BUILD.glob("*/tts-manifest.json"))
    if args.lang:
        manifests = [m for m in manifests if m.parent.name == args.lang]
    if not manifests:
        sys.exit("No manifest. Run `npm run content:build` first.")

    failures, made, skipped = [], 0, 0
    found_only = False

    for path in manifests:
        m, f, s, hit = await run_course(json.loads(path.read_text()), args)
        made, skipped, found_only = made + m, skipped + s, found_only or hit
        failures.extend(f)

    if args.only and not found_only:
        sys.exit(f"No text with id {args.only!r}")

    print(f"\naudio: {made} generated, {skipped} already current, {len(failures)} failed")
    if failures:
        print("\n" + "\n\n".join(failures) + "\n")
        return 1
    print("Re-run `npm run content:build` to attach the new timings.\n")
    return 0


async def run_course(manifest: dict, args) -> tuple[int, list[str], int, bool]:
    """Synthesize one course's texts. Returns (made, failures, skipped, found --only)."""
    lang = manifest["lang"]
    voice = args.voice or manifest["voice"]
    rate = args.rate or manifest["rate"]
    align = manifest.get("align", "words")
    texts = manifest["texts"]
    if args.only:
        texts = [t for t in texts if t["id"] == args.only]

    audio_out = ROOT / "public" / "audio" / lang
    sidecar_out = ROOT / "content" / lang / "audio"
    audio_out.mkdir(parents=True, exist_ok=True)
    sidecar_out.mkdir(parents=True, exist_ok=True)

    failures, made, skipped = [], 0, 0

    for entry in texts:
        tid, words = entry["id"], entry["words"]
        sidecar = sidecar_out / f"{tid}.json"
        mp3 = audio_out / f"{tid}.mp3"

        if not args.force and sidecar.exists() and mp3.exists():
            existing = json.loads(sidecar.read_text())
            if existing.get("bodyHash") == entry["bodyHash"] and existing.get("voice") == voice:
                skipped += 1
                continue

        print(f"  synthesizing {tid} ({len(words)} words) ...", flush=True)
        audio, events = await synth(entry["speak"], voice, rate)

        if align == "chars":
            starts, problem = align_by_chars(words, events)
            if starts is None:
                failures.append(f"{tid}: {problem}")
                continue
        else:
            if len(events) != len(words):
                failures.append(report_drift(tid, words, events))
                continue
            starts = [round(e["start"], 3) for e in events]

        mp3.write_bytes(audio)
        last = events[-1]
        sidecar.write_text(json.dumps({
            "id": tid,
            "voice": voice,
            "rate": rate,
            "duration": round(last["start"] + last["dur"], 3),
            "starts": starts,
            "bodyHash": entry["bodyHash"],
        }, indent=2, ensure_ascii=False))
        made += 1
        print(f"    -> {mp3.relative_to(ROOT)}  {len(audio)/1024:.0f} KB  {starts[-1]:.1f}s  ({len(events)} pieces for {len(words)} words)")

    return made, failures, skipped, bool(texts)


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))

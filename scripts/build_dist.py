#!/usr/bin/env python3
from pathlib import Path
import shutil
root = Path(__file__).resolve().parents[1]
src = root / "src"
dst = root / "dist"
dst.mkdir(exist_ok=True)
files = sorted(src.glob("*.gs"))
parts = ["/**\n * Finbot tài chính — Google Apps Script (standalone).\n"
         " * Concatenated from src/*.gs. Set Script Properties: TELEGRAM_TOKEN, SPREADSHEET_ID;\n"
         " * WEBHOOK_SECRET is created automatically by setupFinbot / goLive if missing.\n"
         " * Optional: GEMINI_API_KEY (Gemini free tier: receipt photos + unparsed text), GEMINI_MODEL.\n"
         " * Do not paste secrets into this file.\n */\n"]
for f in files:
    parts.append("\n\n// ===== " + f.name + " =====\n")
    parts.append(f.read_text(encoding="utf-8").rstrip() + "\n")
(dst / "Code.gs").write_text("".join(parts), encoding="utf-8")
shutil.copy(root / "appsscript.json", dst / "appsscript.json")
print("wrote", dst / "Code.gs", (dst / "Code.gs").stat().st_size)

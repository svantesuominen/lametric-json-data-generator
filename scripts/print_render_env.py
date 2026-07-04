#!/usr/bin/env python3
"""Print OAuth token env vars for pasting into Render dashboard."""
from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")

KEYS = [
    "OURA_ACCESS_TOKEN",
    "OURA_REFRESH_TOKEN",
    "OURA_TOKEN_EXPIRES_AT",
    "FITBIT_ACCESS_TOKEN",
    "FITBIT_REFRESH_TOKEN",
    "FITBIT_TOKEN_EXPIRES_AT",
]

print("Copy these into Render → Environment:\n")
for key in KEYS:
    val = (os.getenv(key) or "").strip().strip("'\"")
    if not val:
        print(f"# MISSING {key}")
        continue
    print(f"{key}={val}")

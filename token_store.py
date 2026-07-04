"""Persist OAuth tokens to disk so refreshes survive process restarts on Render."""
from __future__ import annotations

import json
import os
import time
from pathlib import Path

CACHE_PATH = Path(os.getenv("TOKEN_CACHE_PATH", ".token_cache.json"))

PROVIDER_KEYS = {
    "oura": ("OURA_ACCESS_TOKEN", "OURA_REFRESH_TOKEN", "OURA_TOKEN_EXPIRES_AT"),
    "fitbit": ("FITBIT_ACCESS_TOKEN", "FITBIT_REFRESH_TOKEN", "FITBIT_TOKEN_EXPIRES_AT"),
}


def _read_cache() -> dict:
    if not CACHE_PATH.exists():
        return {}
    try:
        return json.loads(CACHE_PATH.read_text())
    except (OSError, json.JSONDecodeError):
        return {}


def _write_cache(data: dict) -> None:
    try:
        CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
        CACHE_PATH.write_text(json.dumps(data, indent=2))
    except OSError as e:
        print(f"Warning: could not write token cache to {CACHE_PATH}: {e}")


def apply_cached_tokens() -> None:
    """Load cached tokens into os.environ when cache is newer than env expiry."""
    cache = _read_cache()
    if not cache:
        return

    for provider, keys in PROVIDER_KEYS.items():
        entry = cache.get(provider)
        if not entry:
            continue

        access_key, refresh_key, expires_key = keys
        cached_expires = entry.get(expires_key, "")
        env_expires = (os.getenv(expires_key) or "").strip()

        use_cache = False
        if cached_expires and env_expires:
            try:
                use_cache = int(cached_expires) >= int(env_expires)
            except ValueError:
                use_cache = True
        elif entry.get(access_key) and entry.get(refresh_key):
            use_cache = True

        if use_cache:
            for key in keys:
                val = entry.get(key)
                if val:
                    os.environ[key] = str(val)


def save_provider_tokens(provider: str, values: dict[str, str]) -> None:
    """Merge provider tokens into the cache file."""
    if provider not in PROVIDER_KEYS:
        return

    cache = _read_cache()
    entry = cache.setdefault(provider, {})
    entry.update(values)
    entry["updated_at"] = int(time.time())
    _write_cache(cache)

import os
import time
import threading
import requests
import datetime
from collections import defaultdict
from dotenv import load_dotenv, set_key

import token_store

load_dotenv()
token_store.apply_cached_tokens()

OURA_API_URL = "https://api.ouraring.com/v2/usercollection"
ENV_PATH = ".env"

_REFRESH_MARGIN_SECONDS = 3600  # refresh 1 hour before expiry
_refresh_lock = threading.Lock()


def save_token(access_token, refresh_token, expires_in=None):
    """Save new tokens to environment, .env file, and token cache."""
    os.environ["OURA_ACCESS_TOKEN"] = access_token
    os.environ["OURA_REFRESH_TOKEN"] = refresh_token

    cache = {
        "OURA_ACCESS_TOKEN": access_token,
        "OURA_REFRESH_TOKEN": refresh_token,
    }

    try:
        set_key(ENV_PATH, "OURA_ACCESS_TOKEN", access_token)
        set_key(ENV_PATH, "OURA_REFRESH_TOKEN", refresh_token)
    except OSError:
        pass

    if expires_in:
        expires_at = str(int(time.time()) + int(expires_in))
        os.environ["OURA_TOKEN_EXPIRES_AT"] = expires_at
        cache["OURA_TOKEN_EXPIRES_AT"] = expires_at
        try:
            set_key(ENV_PATH, "OURA_TOKEN_EXPIRES_AT", expires_at)
        except OSError:
            pass

    token_store.save_provider_tokens("oura", cache)


def _token_needs_refresh():
    """Return True if the access token is missing or will expire within the margin."""
    token = (os.getenv("OURA_ACCESS_TOKEN") or "").strip()
    if not token:
        return True
    expires_at = os.getenv("OURA_TOKEN_EXPIRES_AT", "").strip()
    if not expires_at:
        return False  # no expiry tracked yet; wait for a 401
    try:
        return time.time() > (int(expires_at) - _REFRESH_MARGIN_SECONDS)
    except ValueError:
        return False


def refresh_oura_token(force=False):
    """Refresh the Oura access token using the refresh token (thread-safe)."""
    with _refresh_lock:
        if not force and not _token_needs_refresh():
            return True  # another thread already refreshed

        client_id = (os.getenv("OURA_CLIENT_ID") or "").strip()
        client_secret = (os.getenv("OURA_CLIENT_SECRET") or "").strip()
        refresh_token = (os.getenv("OURA_REFRESH_TOKEN") or "").strip()

        if not all([client_id, client_secret, refresh_token]):
            print("Missing Oura credentials (CLIENT_ID, CLIENT_SECRET, or REFRESH_TOKEN). Cannot refresh.")
            return False

        token_url = "https://api.ouraring.com/oauth/token"
        data = {
            "grant_type": "refresh_token",
            "refresh_token": refresh_token,
            "client_id": client_id,
            "client_secret": client_secret,
        }
        headers = {"Content-Type": "application/x-www-form-urlencoded"}

        r = None
        try:
            r = requests.post(token_url, headers=headers, data=data, timeout=10)
            r.raise_for_status()
            tokens = r.json()

            new_access = tokens.get("access_token")
            new_refresh = tokens.get("refresh_token")
            expires_in = tokens.get("expires_in")

            if new_access and new_refresh:
                save_token(new_access, new_refresh, expires_in)
                print("Successfully refreshed Oura token.")
                return True
        except Exception as e:
            print(f"Failed to refresh Oura token: {e}")
            if r is not None and getattr(r, "text", None):
                print(f"Response: {r.text}")
            print(
                "Oura: run  python3 scripts/reauth.py  to re-authorize "
                "(refresh tokens are single-use; external usage breaks the chain)."
            )

        return False


def get_oura_headers():
    token = os.getenv("OURA_ACCESS_TOKEN", "").strip()
    if not token:
        return {}
    return {"Authorization": f"Bearer {token}"}


def make_request(url, params=None):
    """Make a GET request with proactive + reactive token refresh."""
    if _token_needs_refresh():
        refresh_oura_token()

    headers = get_oura_headers()
    if not headers:
        return None

    try:
        r = requests.get(url, headers=headers, params=params, timeout=10)

        if r.status_code == 401:
            print("Oura token expired (401), attempting refresh...")
            if refresh_oura_token(force=True):
                headers = get_oura_headers()
                r = requests.get(url, headers=headers, params=params, timeout=10)
            else:
                print("Token refresh failed or not possible.")
                return None

        if r.status_code in (401, 403):
            detail = (r.text or "").strip()[:800] or "(empty body)"
            print(
                f"Oura HTTP {r.status_code} (after refresh if applicable). "
                f"Often: missing OAuth scope, lapsed membership, or data not available for this account. "
                f"Response: {detail}"
            )

        r.raise_for_status()
        return r.json()
    except Exception as e:
        print(f"Error making Oura request: {e}")
        return None

def get_sleep_data():
    """
    Fetch the most recent daily sleep document.
    Returns a dict with 'total_sleep_duration' (seconds) and 'score' (0-100), or None if failed.
    """
    today = datetime.date.today()
    last_week = today - datetime.timedelta(days=7)
    
    params = {
        "start_date": last_week.isoformat(), 
        "end_date": today.isoformat()
    }
    
    # Fetch sleep sessions for duration
    url_sleep = f"{OURA_API_URL}/sleep"
    sleep_data = make_request(url_sleep, params=params)
    if not sleep_data:
        return None
        
    # Fetch daily sleep for score
    url_daily = f"{OURA_API_URL}/daily_sleep"
    daily_data = make_request(url_daily, params=params)
    if not daily_data:
        # If sleep_data exists but daily_data fails, we can still return partial but let's be strict
        return None
    
    # Get latest sleep session for duration
    sleep_docs = sleep_data.get("data", [])
    daily_docs = daily_data.get("data", [])
    
    if not sleep_docs:
        return None
        
    latest_sleep = sorted(sleep_docs, key=lambda x: x.get("day", ""), reverse=True)[0]
    
    # Try to find matching daily sleep for score
    sleep_day = latest_sleep.get("day")
    score = 0
    for daily in daily_docs:
        if daily.get("day") == sleep_day:
            score = daily.get("score", 0)
            break
    
    result = {
        "total_sleep_duration": latest_sleep.get("total_sleep_duration", 0),
        "score": score,
        "day": sleep_day
    }
    return result

def get_workout_counts_this_year():
    """
    Count workouts by activity type for the current calendar year.
    Returns a dict mapping activity names to counts, e.g. {"cycling": 42, "running": 15}.
    """
    today = datetime.date.today()
    start_of_year = datetime.date(today.year, 1, 1)
    rows = _collect_paginated("workout", start_of_year, today)
    counts = defaultdict(int)
    for w in rows:
        activity = w.get("activity")
        if activity:
            counts[activity] += 1
    return dict(sorted(counts.items(), key=lambda x: -x[1]))


def _sum_workout_distance_meters(start_date, end_date, activities):
    """
    Sum workout distances (meters) for activities in the given set.
    Follows Oura next_token pagination for large ranges.
    """
    url = f"{OURA_API_URL}/workout"
    total_distance = 0.0
    next_token = None
    while True:
        params = {
            "start_date": start_date.isoformat(),
            "end_date": end_date.isoformat(),
        }
        if next_token:
            params["next_token"] = next_token
        workout_data = make_request(url, params=params)
        if not workout_data:
            break
        for w in workout_data.get("data", []):
            if w.get("activity") in activities:
                distance = w.get("distance")
                if distance is not None:
                    total_distance += float(distance)
        next_token = workout_data.get("next_token")
        if not next_token:
            break
    return total_distance


def get_cycling_distance_this_year():
    """
    Sum distance for 'cycling' workouts for the current year.
    Returns total distance in meters.
    """
    today = datetime.date.today()
    start_of_year = datetime.date(today.year, 1, 1)
    return _sum_workout_distance_meters(start_of_year, today, frozenset({"cycling"}))


def get_running_distance_this_year():
    """
    Sum distance for 'running' workouts for the current year.
    Returns total distance in meters.
    """
    today = datetime.date.today()
    start_of_year = datetime.date(today.year, 1, 1)
    return _sum_workout_distance_meters(start_of_year, today, frozenset({"running"}))


# Rolling window for sleep-debt heuristic (not configurable via env).
_SLEEP_DEBT_WINDOW_DAYS = 14


def _collect_paginated(endpoint, start_date, end_date):
    """Fetch all documents for a usercollection endpoint that supports next_token."""
    url = f"{OURA_API_URL}/{endpoint}"
    rows = []
    next_token = None
    while True:
        params = {
            "start_date": start_date.isoformat(),
            "end_date": end_date.isoformat(),
        }
        if next_token:
            params["next_token"] = next_token
        data = make_request(url, params=params)
        if not data:
            break
        rows.extend(data.get("data", []))
        next_token = data.get("next_token")
        if not next_token:
            break
    return rows


def _daily_aggregate_duration_to_seconds(value):
    """
    Convert a duration from daily_sleep-style fields to seconds.
    Heuristic: large values = seconds; mid-range = minutes; small = hours.
    """
    if value is None:
        return None
    v = float(value)
    if v >= 2000:
        return int(round(v))
    if v >= 120:
        return int(round(v * 60))
    return int(round(v * 3600))


def get_sleep_debt_heuristic():
    """
    Rolling sum of max(0, need - actual) over recent days.
    Need comes from daily_sleep.sleep_need (Oura API). Actual prefers summed
    /sleep session total_sleep_duration per day (seconds); falls back to
    daily_sleep.total_sleep_duration when no sessions exist for that day.
    Not the same as Oura app Sleep Debt.

    Returns dict: debt_seconds, window_days.
    """
    today = datetime.date.today()
    start = today - datetime.timedelta(days=_SLEEP_DEBT_WINDOW_DAYS)

    daily_docs = _collect_paginated("daily_sleep", start, today)
    sleep_docs = _collect_paginated("sleep", start, today)

    by_day_seconds = defaultdict(float)
    for doc in sleep_docs:
        day = doc.get("day")
        dur = doc.get("total_sleep_duration")
        if not day or dur is None:
            continue
        by_day_seconds[day] += float(dur)

    debt = 0
    for doc in daily_docs:
        day = doc.get("day")
        if not day:
            continue
        need_raw = doc.get("sleep_need")
        if need_raw is None:
            continue
        need_sec = _daily_aggregate_duration_to_seconds(need_raw)
        if need_sec is None:
            continue

        actual_sec = int(round(by_day_seconds.get(day, 0.0)))
        if actual_sec <= 0:
            at = doc.get("total_sleep_duration")
            if at is not None:
                conv = _daily_aggregate_duration_to_seconds(at)
                if conv is not None:
                    actual_sec = conv

        shortfall = need_sec - actual_sec
        if shortfall > 0:
            debt += shortfall

    return {"debt_seconds": debt, "window_days": _SLEEP_DEBT_WINDOW_DAYS}


# Oura often returns vascular_age null for the most recent day while the value is still stabilizing;
# older days usually have the last good estimate. Use pagination and skip nulls.
_CARDIOVASCULAR_AGE_LOOKBACK_DAYS = 90


def get_latest_cardiovascular_age():
    """
    Most recent daily cardiovascular age (vascular_age) from Oura.
    Walks newest-to-oldest days and returns the first non-null vascular_age.
    """
    today = datetime.date.today()
    start = today - datetime.timedelta(days=_CARDIOVASCULAR_AGE_LOOKBACK_DAYS)
    docs = _collect_paginated("daily_cardiovascular_age", start, today)
    if not docs:
        return None
    for doc in sorted(docs, key=lambda x: x.get("day") or "", reverse=True):
        age = doc.get("vascular_age")
        if age is None:
            continue
        try:
            return int(round(float(age)))
        except (TypeError, ValueError):
            continue
    return None

def get_activity_calories():
    """
    Fetch the most recent daily activity calories.
    Returns total_calories (active + resting) from the latest daily activity data.
    """
    today = datetime.date.today()
    last_week = today - datetime.timedelta(days=7)
    
    params = {
        "start_date": last_week.isoformat(),
        "end_date": today.isoformat()
    }
    
    url = f"{OURA_API_URL}/daily_activity"
    data = make_request(url, params=params)
    if not data:
        return 0
    
    # Get latest activity document
    docs = data.get("data", [])
    if not docs:
        return 0
        
    latest = sorted(docs, key=lambda x: x.get("day", ""), reverse=True)[0]
    
    # total_calories includes both active and resting calories
    return latest.get("total_calories", 0)

def get_daily_metrics():
    """
    Fetch the most recent daily readiness and activity metrics.
    Returns dict with 'readiness_score', 'steps', and 'activity_score'.
    """
    today = datetime.date.today()
    last_week = today - datetime.timedelta(days=7)
    
    params = {
        "start_date": last_week.isoformat(),
        "end_date": today.isoformat()
    }
    
    result = {"readiness_score": 0, "steps": 0, "activity_score": 0}
    
    # Fetch readiness
    url_readiness = f"{OURA_API_URL}/daily_readiness"
    readiness_data = make_request(url_readiness, params=params)
    
    if readiness_data:
        readiness_docs = readiness_data.get("data", [])
        if readiness_docs:
            latest_readiness = sorted(readiness_docs, key=lambda x: x.get("day", ""), reverse=True)[0]
            result["readiness_score"] = latest_readiness.get("score", 0)
    
    # Fetch activity for steps
    url_activity = f"{OURA_API_URL}/daily_activity"
    activity_data = make_request(url_activity, params=params)
    
    if activity_data:
        activity_docs = activity_data.get("data", [])
        if activity_docs:
            # Try to find today's data first
            today_str = today.isoformat()
            today_activity = None
            for doc in activity_docs:
                if doc.get("day") == today_str:
                    today_activity = doc
                    break
            
            # If today's data exists, use it; otherwise fall back to latest
            if today_activity:
                result["steps"] = today_activity.get("steps", 0)
                result["activity_score"] = today_activity.get("score", 0)
            else:
                latest_activity = sorted(activity_docs, key=lambda x: x.get("day", ""), reverse=True)[0]
                result["steps"] = latest_activity.get("steps", 0)
                result["activity_score"] = latest_activity.get("score", 0)
    
    return result

def get_avg_hrv_heartrate():
    """
    Fetch sleep data and calculate average HRV and Heart Rate for the most recent
    3 days and 7 days. Returns a dict with 3d and 7d averages for both metrics.
    """
    today = datetime.date.today()
    start = today - datetime.timedelta(days=10)

    params = {
        "start_date": start.isoformat(),
        "end_date": today.isoformat(),
    }

    url = f"{OURA_API_URL}/sleep"
    data = make_request(url, params=params)
    empty = {"avg_hrv_3d": 0, "avg_hrv_7d": 0, "avg_hr_3d": 0, "avg_hr_7d": 0}
    if not data:
        return empty

    docs = data.get("data", [])
    if not docs:
        return empty

    sorted_docs = sorted(docs, key=lambda x: x.get("day", ""), reverse=True)

    valid_docs = [
        d for d in sorted_docs
        if d.get("average_hrv") is not None and d.get("average_heart_rate") is not None
    ]

    def _avg(items, key):
        if not items:
            return 0
        return int(round(sum(d[key] for d in items) / len(items)))

    top3 = valid_docs[:3]
    top7 = valid_docs[:7]

    return {
        "avg_hrv_3d": _avg(top3, "average_hrv"),
        "avg_hrv_7d": _avg(top7, "average_hrv"),
        "avg_hr_3d": _avg(top3, "average_heart_rate"),
        "avg_hr_7d": _avg(top7, "average_heart_rate"),
    }

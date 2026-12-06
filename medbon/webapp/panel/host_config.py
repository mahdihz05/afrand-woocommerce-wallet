"""Private, package-specific configuration for Python hosting."""
import json
from pathlib import Path


def load_host_config(path: Path) -> dict:
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        required = ("SECRET_KEY", "PANEL_USERNAME", "PANEL_PASSWORD_HASH",
                    "WC_BASE_URL", "WC_STAGING_HOST")
        if not isinstance(data, dict) or any(
            not isinstance(data.get(key), str) or not data[key].strip() for key in required
        ):
            raise ValueError
        if type(data.get("WC_WRITES_ENABLED")) is not bool:
            raise ValueError
        credentials = ("WC_CONSUMER_KEY", "WC_CONSUMER_SECRET")
        if any(key in data for key in credentials):
            if any(not isinstance(data.get(key), str) or not data[key].strip() for key in credentials):
                raise ValueError
            required += credentials
    except (OSError, ValueError):
        # Do not echo file contents or fall back to potentially unsafe environment values.
        raise ValueError("Invalid private host-config.json; restore the original package configuration") from None
    return {**{key: data[key] for key in required},
            "WC_WRITES_ENABLED": data["WC_WRITES_ENABLED"], "PANEL_AUTH_ENABLED": True,
            "WALLET_MODE": True}

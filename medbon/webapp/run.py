import os
from pathlib import Path
from dotenv import load_dotenv
from panel.app import create_app
from panel.host_config import load_host_config
from werkzeug.middleware.proxy_fix import ProxyFix

load_dotenv()
host_config = load_host_config(Path(__file__).resolve().with_name("host-config.json"))
app = create_app({
    **({"DATABASE": os.path.abspath(os.environ["AFRAND_DATABASE"])} if os.getenv("AFRAND_DATABASE") else {}),
    "SECRET_KEY": os.getenv("FLASK_SECRET_KEY"),
    "WC_CONSUMER_KEY": os.getenv("WC_CONSUMER_KEY", ""),
    "WC_CONSUMER_SECRET": os.getenv("WC_CONSUMER_SECRET", ""),
    "WC_WRITES_ENABLED": os.getenv("WC_WRITES_ENABLED", "false"),
    "WC_ENVIRONMENT": os.getenv("WC_ENVIRONMENT", "staging"),
    "WC_TIMEOUT": os.getenv("WC_TIMEOUT", "15"),
    "WC_READ_TIMEOUT": os.getenv("WC_READ_TIMEOUT", "5"),
    "PANEL_AUTH_ENABLED": os.getenv("PANEL_AUTH_ENABLED", "true").lower() == "true",
    "PANEL_USERNAME": os.getenv("PANEL_USERNAME", "demo"),
    "PANEL_PASSWORD_HASH": os.getenv("PANEL_PASSWORD_HASH", ""),
    "WALLET_MODE": os.getenv("WALLET_MODE", "true").lower() == "true",
    **host_config,
    **{key: host_config[key] if "WC_CONSUMER_KEY" in host_config
       else os.getenv(key, host_config.get(key, ""))
       for key in ("WC_BASE_URL", "WC_STAGING_HOST")},
})

# Enable only behind the deployment's single, trusted Nginx proxy.
if os.getenv("AFRAND_TRUST_PROXY", "false").lower() == "true":
    app.wsgi_app = ProxyFix(app.wsgi_app, x_proto=1)

application = app

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=int(os.getenv("PORT", "5055")), debug=False)

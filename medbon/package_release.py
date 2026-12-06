"""Rebuild the three distributable archives from the versioned source."""
from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


ROOT = Path(__file__).resolve().parent
BRIDGE = "afrand-faraz-wallet-bridge"
WEB_FILES = (
    "demo/afrand-accounting-sample.xlsx",
    "passenger_wsgi.py",
    "requirements.txt",
    "run.py",
    "wsgi.py",
    "panel/__init__.py",
    "panel/accounting.py",
    "panel/app.py",
    "panel/auth.py",
    "panel/domain.py",
    "panel/host_config.py",
    "panel/ledger.py",
    "panel/wallet.py",
    "panel/woo.py",
    "static/app.css",
    "static/app.js",
    "static/cart.svg",
    "static/fonts/Vazirmatn-VF.woff2",
    "static/login.css",
    "static/medbon-logo.png",
    "static/wallet.css",
    "static/wallet.js",
    "templates/index.html",
    "templates/login.html",
    "templates/wallet.html",
    "static/fonts/OFL.txt",
    "static/fonts/README.md",
    ".env.example",
)
PATCH_FILES = ("panel/wallet.py", "static/wallet.js", "templates/wallet.html")
BRIDGE_FILES = (
    "admin-wallets.php",
    "afrand-faraz-wallet-bridge.php",
    "checkout-compatibility.php",
    "credit-notifications.php",
)


def make_zip(output, source, paths, prefix=""):
    with ZipFile(output, "x", compression=ZIP_DEFLATED, compresslevel=9) as archive:
        for path in sorted(paths):
            entry = ZipInfo(prefix + path)
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, (source / path).read_bytes(), ZIP_DEFLATED, compresslevel=9)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="directory for the archives")
    output = parser.parse_args().output
    output.mkdir(parents=True, exist_ok=True)
    jobs = (
        (BRIDGE + "-1.2.1.zip", ROOT / "wordpress" / BRIDGE, BRIDGE_FILES, BRIDGE + "/"),
        ("medbon-panel-full.zip", ROOT / "webapp", WEB_FILES, ""),
        ("medbon-panel-currency-update.zip", ROOT / "webapp", PATCH_FILES, ""),
    )
    for name, source, paths, prefix in jobs:
        make_zip(output / name, source, paths, prefix)
    sums = "".join(f"{sha256((output / name).read_bytes()).hexdigest()}  {name}\n"
                   for name, *_ in jobs)
    with (output / "SHA256SUMS.txt").open("x", encoding="utf-8", newline="\n") as file:
        file.write(sums)


if __name__ == "__main__":
    main()

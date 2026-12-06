"""Application-owned WSGI entry point for CloudLinux Python Selector."""
import sys
from pathlib import Path

root = str(Path(__file__).resolve().parent)
if root not in sys.path:
    sys.path.insert(0, root)

from run import app as application

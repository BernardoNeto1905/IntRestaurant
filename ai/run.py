"""Entrada sem dependências externas: python ai/run.py <comando>."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent / "src"))

from smartrest_ai.cli import main  # noqa: E402


if __name__ == "__main__":
    main()

"""
Team Availability Tracker - Flask + SQLite Backend
VirtualWorks Full Stack Development Internship Task
"""

import os
import sqlite3
from pathlib import Path
from typing import Any

from flask import Flask, jsonify, render_template, request

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_DB_PATH = BASE_DIR / "team.db"

SEED_MEMBERS = [
    ("Aarav Sharma", "Lead Full Stack Engineer", 1),
    ("Maya Patel", "Frontend Developer", 1),
    ("Liam O'Connor", "Backend Engineer", 0),
    ("Sophia Chen", "UI/UX Designer", 1),
    ("Noah Williams", "DevOps Engineer", 1),
    ("Priya Nair", "QA Automation Engineer", 0),
    ("Ethan Brooks", "Product Manager", 1),
    ("Elena Martinez", "Data Analyst", 0),
]


def get_db_path() -> Path:
    """Resolve the SQLite database file path (supports DATABASE_PATH env override)."""
    env_path = os.environ.get("DATABASE_PATH")
    if env_path:
        return Path(env_path).resolve()
    return DEFAULT_DB_PATH


def get_connection() -> sqlite3.Connection:
    """Open a SQLite connection configured to return rows by column name."""
    db_path = get_db_path()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    """Create the members table and seed 8 sample members only when empty."""
    with get_connection() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS members (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                role TEXT NOT NULL,
                available INTEGER NOT NULL DEFAULT 1 CHECK (available IN (0, 1))
            )
            """
        )
        count = conn.execute("SELECT COUNT(*) FROM members").fetchone()[0]
        if count == 0:
            conn.executemany(
                "INSERT INTO members (name, role, available) VALUES (?, ?, ?)",
                SEED_MEMBERS,
            )
        conn.commit()


def serialize_member(row: sqlite3.Row) -> dict[str, Any]:
    """Convert a SQLite row into a clean JSON-serializable dictionary."""
    return {
        "id": int(row["id"]),
        "name": str(row["name"]),
        "role": str(row["role"]),
        "available": bool(row["available"]),
    }


def create_app() -> Flask:
    """Create and configure the Flask application instance."""
    flask_app = Flask(
        __name__,
        template_folder=str(BASE_DIR / "templates"),
        static_folder=str(BASE_DIR / "static"),
    )

    init_db()

    @flask_app.route("/")
    def index():
        """Serve the Team Availability Tracker dashboard."""
        return render_template("index.html")

    @flask_app.route("/members", methods=["GET"])
    def get_members():
        """Return all team members and their saved availability from SQLite."""
        with get_connection() as conn:
            rows = conn.execute(
                "SELECT id, name, role, available FROM members ORDER BY id ASC"
            ).fetchall()
        return jsonify([serialize_member(row) for row in rows]), 200

    @flask_app.route("/members/<int:member_id>", methods=["PATCH"])
    def update_member_availability(member_id: int):
        """Update a member's availability after strict boolean validation."""
        payload = request.get_json(silent=True)

        if not isinstance(payload, dict) or "available" not in payload:
            return (
                jsonify(
                    {
                        "error": (
                            "Invalid request body. Provide a JSON object with a "
                            "boolean 'available' field."
                        )
                    }
                ),
                400,
            )

        available_value = payload["available"]
        if not isinstance(available_value, bool):
            return (
                jsonify(
                    {
                        "error": (
                            "Invalid 'available' value. Expected a boolean "
                            "(true or false)."
                        )
                    }
                ),
                400,
            )

        with get_connection() as conn:
            existing = conn.execute(
                "SELECT id FROM members WHERE id = ?",
                (member_id,),
            ).fetchone()

            if existing is None:
                return jsonify({"error": f"Member with id {member_id} not found."}), 404

            conn.execute(
                "UPDATE members SET available = ? WHERE id = ?",
                (1 if available_value else 0, member_id),
            )
            conn.commit()

            updated = conn.execute(
                "SELECT id, name, role, available FROM members WHERE id = ?",
                (member_id,),
            ).fetchone()

        return jsonify(serialize_member(updated)), 200

    @flask_app.errorhandler(404)
    def handle_not_found(_error):
        """Return JSON for unknown API routes."""
        if request.path.startswith("/members"):
            return jsonify({"error": "Member not found."}), 404
        return jsonify({"error": "Resource not found."}), 404

    @flask_app.errorhandler(405)
    def handle_method_not_allowed(_error):
        """Return JSON for unsupported HTTP methods."""
        return jsonify({"error": "Method not allowed."}), 405

    @flask_app.errorhandler(500)
    def handle_server_error(_error):
        """Return a safe JSON error without exposing stack traces."""
        return jsonify({"error": "Internal server error."}), 500

    return flask_app


app = create_app()


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    debug_mode = os.environ.get("FLASK_DEBUG", "0") == "1"
    app.run(host="0.0.0.0", port=port, debug=debug_mode)

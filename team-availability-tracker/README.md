# Team Availability Tracker

A full-stack **Team Availability Tracker** web application built with **Python Flask**, **SQLite**, **HTML5**, **CSS3**, and **Vanilla JavaScript** for the VirtualWorks Full Stack Development internship task.

Track who on the team is currently available or unavailable in real time. Every availability toggle is validated and persisted directly to SQLite, and the dashboard updates card styles and summary counts only after receiving confirmation from the Flask backend.

## Screenshots

### Desktop View
![Team Availability Tracker Desktop Screenshot](screenshots/desktop.png)

### Mobile View
![Team Availability Tracker Mobile Screenshot](screenshots/mobile.png)

## Features

- **SQLite Persistence**: Stores team members in a `members` table (`id`, `name`, `role`, `available` stored as `0` or `1`).
- **Idempotent Seeding**: Automatically inserts 8 sample team members on first database initialization without creating duplicates on restart.
- **RESTful Flask API**: `GET /members` and `PATCH /members/<id>` with strict boolean validation, parameterized SQL queries, and clean JSON error responses (`400`, `404`, `405`, `500`).
- **Server-Confirmed Toggles**: Cards change color, icon, label, and summary counts **only** after the server confirms the update.
- **Safe Failure Handling**: Failed requests revert the toggle to its previous state, keep counts accurate, and display a friendly dismissible error banner.
- **Duplicate-Request Guard**: Disables an in-flight member toggle while its `PATCH` request completes to prevent conflicting updates.
- **Live Summary Counts**: Displays Total, Available, and Unavailable counts that always stay synchronized with the database-backed cards.
- **Filter & Search**: Quickly filter by `All`, `Available`, or `Unavailable`, and search by member name or role.
- **Responsive & Accessible UI**: Multi-column desktop grid (4 columns at desktop width) and single-column mobile layout with touch-friendly switches, visible focus rings, screen-reader announcements, and reduced-motion support.

## Technologies Used

- **Backend**: Python 3.10+, Flask 3.x
- **Database**: SQLite 3 (Python standard library `sqlite3`)
- **Frontend**: HTML5, CSS3, Vanilla JavaScript (Fetch API)
- **No React, No Node.js, No `localStorage` database**

## Project Structure

```text
team-availability-tracker/
├── app.py
├── requirements.txt
├── README.md
├── .gitignore
├── templates/
│   └── index.html
├── static/
│   ├── style.css
│   └── script.js
└── screenshots/
    ├── desktop.png
    └── mobile.png
```

## Installation & Setup

1. **Clone the repository**
   ```bash
   git clone <your-repo-url>
   cd team-availability-tracker
   ```

2. **Create and activate a virtual environment**
   ```bash
   python3 -m venv venv
   # macOS / Linux
   source venv/bin/activate
   # Windows (PowerShell)
   venv\Scripts\Activate.ps1
   ```

3. **Install dependencies**
   ```bash
   pip install -r requirements.txt
   ```

4. **Run the application**
   ```bash
   python app.py
   ```

5. **Open in your browser**
   Visit [http://127.0.0.1:5000](http://127.0.0.1:5000).

> The SQLite database file (`team.db`) is created automatically on first launch and seeded with 8 sample team members. Restarting the server preserves all saved availability states.

## Environment Variables (Optional)

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `5000` | Port the Flask server listens on |
| `DATABASE_PATH` | `./team.db` | Custom path for the SQLite database file |
| `FLASK_DEBUG` | `0` | Set to `1` to enable Flask debug mode locally |

## API Documentation

### `GET /members`

Retrieves all team members ordered by `id` from SQLite.

**Response (`200 OK`)**
```json
[
  {
    "id": 1,
    "name": "Aarav Sharma",
    "role": "Lead Full Stack Engineer",
    "available": true
  },
  {
    "id": 2,
    "name": "Maya Patel",
    "role": "Frontend Developer",
    "available": true
  }
]
```

**Example**
```bash
curl http://127.0.0.1:5000/members
```

---

### `PATCH /members/<id>`

Updates the availability of the specified team member.

**Request Body**
```json
{
  "available": false
}
```

**Validation Rules**
- Request body must be a valid JSON object containing the `available` key.
- `available` must be a strict JSON boolean (`true` or `false`). Strings (`"true"`), integers (`1`/`0`), and `null` are rejected with HTTP `400`.
- Non-existent or non-integer member IDs return HTTP `404`.

**Success Response (`200 OK`)**
```json
{
  "id": 1,
  "name": "Aarav Sharma",
  "role": "Lead Full Stack Engineer",
  "available": false
}
```

**Error Responses**

- **`400 Bad Request`** — Invalid JSON body or non-boolean `available` value:
  ```json
  {
    "error": "Invalid 'available' value. Expected a boolean (true or false)."
  }
  ```
- **`404 Not Found`** — Member ID does not exist:
  ```json
  {
    "error": "Member with id 999 not found."
  }
  ```

**Examples**
```bash
# Mark member #1 unavailable
curl -X PATCH http://127.0.0.1:5000/members/1 \
  -H "Content-Type: application/json" \
  -d '{"available": false}'

# Verify 404 for unknown ID
curl -X PATCH http://127.0.0.1:5000/members/999 \
  -H "Content-Type: application/json" \
  -d '{"available": true}'

# Verify 400 for non-boolean input
curl -X PATCH http://127.0.0.1:5000/members/1 \
  -H "Content-Type: application/json" \
  -d '{"available": "true"}'
```

## Database Schema

```sql
CREATE TABLE IF NOT EXISTS members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    role TEXT NOT NULL,
    available INTEGER NOT NULL DEFAULT 1 CHECK (available IN (0, 1))
);
```

## Verification Checklist

- [x] `GET /members` returns all 8 seeded sample members.
- [x] Re-initializing the database or restarting the server does not duplicate records.
- [x] `PATCH /members/<id>` updates availability in SQLite and returns the updated member JSON.
- [x] Unknown and non-integer member IDs return HTTP `404`.
- [x] Invalid, missing, or non-boolean `available` values return HTTP `400`.
- [x] Database retains saved availability changes across page refreshes and server restarts.
- [x] Failed requests revert the toggle to its previous state and display a friendly error message.
- [x] Conflicting repeated requests for the same member are blocked while saving.
- [x] Available/total summary counts always match the displayed member cards.
- [x] Responsive desktop (4-column grid) and mobile (single-column layout) views have no horizontal scrolling.

## License

Created for the VirtualWorks Full Stack Development internship task.

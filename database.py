import os
import select
import sqlite3

DB_NAME = os.path.join(os.path.dirname(os.path.abspath(__file__)), "smartwaste.db")


def get_db():
    conn = sqlite3.connect(DB_NAME)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db():
    conn = get_db()
    cursor = conn.cursor()

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE COLLATE NOCASE,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'Resident',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS reports (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            category TEXT NOT NULL,
            location TEXT NOT NULL,
            lat REAL NOT NULL,
            lng REAL NOT NULL,
            status TEXT NOT NULL DEFAULT 'Pending',
            date TEXT NOT NULL,
            description TEXT,
            photo TEXT,
            before_photo TEXT,
            after_photo TEXT
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS pickups (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            address TEXT NOT NULL,
            date TEXT NOT NULL,
            time TEXT NOT NULL,
            waste TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'Requested'
        )
    """)

    # Keep compatibility with older Smart Waste databases.
    user_columns = {row[1] for row in cursor.execute("PRAGMA table_info(users)").fetchall()}
    if "role" not in user_columns:
        cursor.execute("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'Resident'")

    # Add sample reports only when the existing reports table is empty.
    count = cursor.execute("SELECT COUNT(*) FROM reports").fetchone()[0]
    if count == 0:
        samples = [
            ("Garbage pile near main road", "Roadside", "Lalbagh Road, Bengaluru", 12.9507, 77.5848, "Pending", "Today", "Mixed waste dumped along the roadside."),
            ("Waste beside lake entrance", "Lake", "Ulsoor Lake, Bengaluru", 12.9817, 77.6199, "In Progress", "Today", "Plastic and mixed waste near the entrance."),
            ("Overflowing public bin", "Park", "Cubbon Park, Bengaluru", 12.9763, 77.5929, "Pending", "Yesterday", "Waste has spilled outside the public bin."),
            ("Plastic waste near lake", "Lake", "Sankey Tank, Bengaluru", 13.0108, 77.5710, "Cleaned", "Yesterday", "Plastic waste was removed from the lakeside."),
            ("Litter on walking path", "Park", "Freedom Park, Bengaluru", 12.9767, 77.5733, "In Progress", "Today", "Litter has accumulated along the walking path."),
            ("Garbage near residential street", "Residential", "Basavanagudi, Bengaluru", 12.9435, 77.5680, "Pending", "Today", "Household waste left near the collection point."),
            ("Waste near market entrance", "Roadside", "KR Market, Bengaluru", 12.9635, 77.5765, "Cleaned", "Yesterday", "Market-side waste has been cleared."),
            ("Litter near public garden", "Other", "Indiranagar, Bengaluru", 12.9784, 77.6408, "Pending", "Today", "Mixed litter needs collection."),
            ("Waste on sandy path", "Beach", "Marina Beach, Chennai", 13.0500, 80.2824, "Cleaned", "Yesterday", "Litter collected from the beach.")
        ]
        cursor.executemany("""
            INSERT INTO reports
            (title, category, location, lat, lng, status, date, description)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """, samples)

    pickup_count = cursor.execute("SELECT COUNT(*) FROM pickups").fetchone()[0]
    if pickup_count == 0:
        from datetime import date, timedelta
        tomorrow = (date.today() + timedelta(days=1)).isoformat()
        day_after = (date.today() + timedelta(days=2)).isoformat()
        sample_pickups = [
            ("Ananya Sharma", "12, Green Street, Bengaluru", tomorrow, "8:00 AM – 10:00 AM", "Household waste", "Requested"),
            ("Rahul Kumar", "44, Park View Road, Bengaluru", tomorrow, "10:00 AM – 12:00 PM", "Dry waste / recyclables", "Requested"),
            ("Priya Reddy", "8, Lake Road, Bengaluru", day_after, "2:00 PM – 4:00 PM", "Household waste", "Accepted")
        ]
        cursor.executemany("""
            INSERT INTO pickups (name, address, date, time, waste, status)
            VALUES (?, ?, ?, ?, ?, ?)
        """, sample_pickups)

    conn.commit()
    conn.close()


def create_user(name, email, password_hash, role="Resident"):
    conn = get_db()
    try:
        cursor = conn.execute(
            "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)",
            (name.strip(), email.strip().lower(), password_hash, role)
        )
        conn.commit()
        return cursor.lastrowid
    finally:
        conn.close()


def row_to_user(row):
    return {"id": row["id"], "name": row["name"], "email": row["email"], "role": row["role"]}


def row_to_report(row):
    return {
        "id": row["id"], "title": row["title"], "category": row["category"],
        "location": row["location"], "lat": row["lat"], "lng": row["lng"],
        "status": row["status"], "date": row["date"],
        "description": row["description"], "photo": row["photo"] or "",
        "beforePhoto": row["before_photo"] or "", "afterPhoto": row["after_photo"] or ""
    }


def row_to_pickup(row):
    return {
        "id": row["id"], "name": row["name"], "address": row["address"],
        "date": row["date"], "time": row["time"], "waste": row["waste"],
        "status": row["status"]
    }

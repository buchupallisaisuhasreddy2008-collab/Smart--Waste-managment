import os
import ssl
import smtplib
import sqlite3
from datetime import date
from email.message import EmailMessage
from functools import wraps
from dotenv import load_dotenv
from flask import Flask, request, jsonify, send_from_directory, session, redirect, url_for
from werkzeug.security import generate_password_hash, check_password_hash
from werkzeug.utils import secure_filename

from database import get_db, init_db, row_to_report, row_to_pickup, row_to_user

load_dotenv()

app = Flask(__name__)
app.config["SECRET_KEY"] = os.getenv("SECRET_KEY", "change-this-development-secret-before-deployment")
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_SECURE"] = os.getenv("COOKIE_SECURE", "false").lower() == "true"
app.config["PERMANENT_SESSION_LIFETIME"] = 60 * 60 * 8
app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024

UPLOAD_FOLDER = os.path.join(app.root_path, "uploads")
os.makedirs(os.path.join(UPLOAD_FOLDER, "reports"), exist_ok=True)
os.makedirs(os.path.join(UPLOAD_FOLDER, "cleanup"), exist_ok=True)
ALLOWED_EXTENSIONS = {"png", "jpg", "jpeg", "webp"}


def login_required(function):
    @wraps(function)
    def wrapper(*args, **kwargs):
        if "user_id" not in session:
            return jsonify({"error": "Please log in to continue."}), 401
        return function(*args, **kwargs)
    return wrapper


def role_required(*allowed_roles):
    def decorator(function):
        @wraps(function)
        @login_required
        def wrapper(*args, **kwargs):
            if session.get("role") not in allowed_roles:
                return jsonify({"error": "You do not have permission to perform this action."}), 403
            return function(*args, **kwargs)
        return wrapper
    return decorator


def send_pickup_email(name, address, pickup_date, pickup_time, waste):
    sender = os.getenv("MAIL_SENDER")
    password = os.getenv("MAIL_APP_PASSWORD", "").replace(" ", "")
    admin = os.getenv("ADMIN_EMAIL")
    if not sender or not password or not admin:
        print("Email configuration missing. Check your .env file.")
        return False

    msg = EmailMessage()
    msg["Subject"] = "New Household Waste Pickup Request - Smart Waste"
    msg["From"] = sender
    msg["To"] = admin
    msg.set_content(f"""Hello Admin,

A new household waste pickup request has been submitted!

Resident Name: {name}
Address: {address}
Pickup Date: {pickup_date}
Pickup Time: {pickup_time}
Waste Type: {waste}

Please log in to Smart Waste to review and assign a collector.

Regards,
Smart Waste Team
""")
    try:
        with smtplib.SMTP("smtp.gmail.com", 587, timeout=15) as server:
            server.starttls(context=ssl.create_default_context())
            server.login(sender, password)
            server.send_message(msg)
        print("Pickup notification email sent successfully!")
        return True
    except Exception as error:
        print("Email sending failed:", error)
        return False


def allowed_file(filename):
    return "." in filename and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXTENSIONS


def save_image(file, folder):
    if not file or file.filename == "":
        return ""
    if not allowed_file(file.filename):
        raise ValueError("Only PNG, JPG, JPEG and WEBP images are allowed.")
    import uuid
    filename = secure_filename(file.filename)
    unique_name = uuid.uuid4().hex + "_" + filename
    destination = os.path.join(UPLOAD_FOLDER, folder)
    file.save(os.path.join(destination, unique_name))
    return f"/uploads/{folder}/{unique_name}"


# ---------------- AUTHENTICATION ----------------
@app.route("/login")
def login_page():
    if "user_id" in session:
        return redirect(url_for("home"))
    return send_from_directory(app.root_path, "login.html")


@app.route("/api/auth/register", methods=["POST"])
def register():
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))

    if not name or not email or not password:
        return jsonify({"error": "Please fill in all fields."}), 400
    if len(name) > 80 or len(email) > 150 or "@" not in email:
        return jsonify({"error": "Enter a valid name and email address."}), 400
    if len(password) < 8:
        return jsonify({"error": "Password must contain at least 8 characters."}), 400

    try:
        user_id = create_resident(name, email, password)
    except sqlite3.IntegrityError:
        return jsonify({"error": "An account with this email already exists."}), 409

    conn = get_db()
    row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    conn.close()
    session.clear()
    session.permanent = True
    session["user_id"] = user_id
    session["role"] = "Resident"
    session["name"] = name
    return jsonify({"user": row_to_user(row)}), 201


def create_resident(name, email, password):
    conn = get_db()
    try:
        cursor = conn.execute(
            "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'Resident')",
            (name, email, generate_password_hash(password))
        )
        conn.commit()
        return cursor.lastrowid
    finally:
        conn.close()


@app.route("/api/auth/login", methods=["POST"])
def login():
    data = request.get_json(silent=True) or {}
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    if not email or not password:
        return jsonify({"error": "Enter your email and password."}), 400

    conn = get_db()
    row = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    conn.close()
    if row is None or not check_password_hash(row["password_hash"], password):
        return jsonify({"error": "Incorrect email or password."}), 401

    session.clear()
    session.permanent = True
    session["user_id"] = row["id"]
    session["role"] = row["role"]
    session["name"] = row["name"]
    return jsonify({"user": row_to_user(row)})


@app.route("/api/auth/me", methods=["GET"])
@login_required
def current_user():
    conn = get_db()
    row = conn.execute("SELECT * FROM users WHERE id = ?", (session["user_id"],)).fetchone()
    conn.close()
    if row is None:
        session.clear()
        return jsonify({"error": "Account not found. Please log in again."}), 401
    return jsonify({"user": row_to_user(row)})


@app.route("/api/auth/logout", methods=["POST"])
@login_required
def logout():
    session.clear()
    return jsonify({"message": "Logged out successfully."})


# ---------------- FRONTEND / STATIC FILES ----------------
@app.route("/")
def home():
    if "user_id" not in session:
        return redirect(url_for("login_page"))
    return send_from_directory(app.root_path, "index.html")


@app.route("/<path:filename>")
def frontend_files(filename):
    if filename in {"app.py", "database.py", "smartwaste.db", ".env", "create_staff.py"}:
        return jsonify({"error": "Not found"}), 404
    return send_from_directory(app.root_path, filename)


@app.route("/uploads/<folder>/<filename>")
@login_required
def uploaded_file(folder, filename):
    if folder not in {"reports", "cleanup"}:
        return jsonify({"error": "Invalid folder"}), 404
    return send_from_directory(os.path.join(UPLOAD_FOLDER, folder), filename)


# ---------------- GARBAGE REPORTS ----------------
@app.route("/api/reports", methods=["GET"])
@login_required
def get_reports():
    conn = get_db()
    rows = conn.execute("SELECT * FROM reports ORDER BY id DESC").fetchall()
    conn.close()
    return jsonify([row_to_report(row) for row in rows])


@app.route("/api/reports", methods=["POST"])
@role_required("Resident")
def create_report():
    try:
        title = request.form.get("title", "").strip()
        category = request.form.get("category", "").strip()
        location = request.form.get("location", "").strip()
        if not title or not category or not location:
            return jsonify({"error": "Please fill all required fields."}), 400
        lat = float(request.form.get("lat", 12.9716))
        lng = float(request.form.get("lng", 77.5946))
        photo = save_image(request.files.get("photo"), "reports")
        conn = get_db()
        cursor = conn.execute("""
            INSERT INTO reports
            (title, category, location, lat, lng, status, date, description, photo, before_photo)
            VALUES (?, ?, ?, ?, ?, 'Pending', ?, ?, ?, ?)
        """, (title, category, location, lat, lng, date.today().isoformat(),
              "Community-submitted garbage report.", photo, photo))
        report_id = cursor.lastrowid
        conn.commit()
        row = conn.execute("SELECT * FROM reports WHERE id = ?", (report_id,)).fetchone()
        conn.close()
        return jsonify(row_to_report(row)), 201
    except ValueError as error:
        return jsonify({"error": str(error)}), 400


@app.route("/api/reports/<int:report_id>/status", methods=["PATCH"])
@role_required("Authority")
def update_report_status(report_id):
    data = request.get_json(silent=True) or {}
    status = data.get("status")
    if status not in {"Pending", "In Progress", "Cleaned"}:
        return jsonify({"error": "Invalid status."}), 400
    conn = get_db()
    if status == "In Progress":
        conn.execute("UPDATE reports SET status = ?, before_photo = photo WHERE id = ?", (status, report_id))
    else:
        conn.execute("UPDATE reports SET status = ? WHERE id = ?", (status, report_id))
    row = conn.execute("SELECT * FROM reports WHERE id = ?", (report_id,)).fetchone()
    conn.commit()
    conn.close()
    if row is None:
        return jsonify({"error": "Report not found."}), 404
    return jsonify(row_to_report(row))


@app.route("/api/reports/<int:report_id>/after-photo", methods=["PATCH"])
@role_required("Authority")
def upload_after_photo(report_id):
    try:
        photo = save_image(request.files.get("photo"), "cleanup")
        if not photo:
            return jsonify({"error": "Please select an image."}), 400
        conn = get_db()
        conn.execute("UPDATE reports SET after_photo = ?, status = 'Cleaned' WHERE id = ?", (photo, report_id))
        row = conn.execute("SELECT * FROM reports WHERE id = ?", (report_id,)).fetchone()
        conn.commit()
        conn.close()
        if row is None:
            return jsonify({"error": "Report not found."}), 404
        return jsonify(row_to_report(row))
    except ValueError as error:
        return jsonify({"error": str(error)}), 400


# ---------------- HOUSEHOLD PICKUPS ----------------
@app.route("/api/pickups", methods=["GET"])
@role_required("Collector")
def get_pickups():
    conn = get_db()
    rows = conn.execute("SELECT * FROM pickups ORDER BY id DESC").fetchall()
    conn.close()
    return jsonify([row_to_pickup(row) for row in rows])


@app.route("/api/pickups", methods=["POST"])
@role_required("Resident")
def create_pickup():
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    address = str(data.get("address", "")).strip()
    pickup_date = str(data.get("date", ""))
    pickup_time = str(data.get("time", "")).strip()
    waste = str(data.get("waste", "")).strip()
    if not all([name, address, pickup_date, pickup_time, waste]):
        return jsonify({"error": "Please fill all fields."}), 400
    try:
        parsed_date = date.fromisoformat(pickup_date)
        if parsed_date < date.today():
            return jsonify({"error": "Choose today or a future date."}), 400
    except ValueError:
        return jsonify({"error": "Invalid pickup date."}), 400

    conn = get_db()
    cursor = conn.execute("""
        INSERT INTO pickups (name, address, date, time, waste, status)
        VALUES (?, ?, ?, ?, ?, 'Requested')
    """, (name, address, pickup_date, pickup_time, waste))
    pickup_id = cursor.lastrowid
    conn.commit()
    row = conn.execute("SELECT * FROM pickups WHERE id = ?", (pickup_id,)).fetchone()
    conn.close()
    send_pickup_email(name, address, pickup_date, pickup_time, waste)
    return jsonify(row_to_pickup(row)), 201


@app.route("/api/pickups/<int:pickup_id>/status", methods=["PATCH"])
@role_required("Collector")
def update_pickup_status(pickup_id):
    data = request.get_json(silent=True) or {}
    status = data.get("status")
    if status not in {"Requested", "Accepted", "Completed"}:
        return jsonify({"error": "Invalid pickup status."}), 400
    conn = get_db()
    conn.execute("UPDATE pickups SET status = ? WHERE id = ?", (status, pickup_id))
    row = conn.execute("SELECT * FROM pickups WHERE id = ?", (pickup_id,)).fetchone()
    conn.commit()
    conn.close()
    if row is None:
        return jsonify({"error": "Pickup not found."}), 404
    return jsonify(row_to_pickup(row))


@app.errorhandler(413)
def file_too_large(error):
    return jsonify({"error": "Image must be 5 MB or smaller."}), 413


# Create/migrate the database when the application starts (also works under WSGI).
init_db()

if __name__ == "__main__":
    print("Smart Waste backend is running at http://127.0.0.1:5000")
    app.run(debug=True, port=5000)

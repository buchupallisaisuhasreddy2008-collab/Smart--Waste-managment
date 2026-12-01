"""Create an Authority or Collector login from the project terminal."""
from getpass import getpass
from werkzeug.security import generate_password_hash
from database import init_db, create_user

init_db()
print("Create a Smart Waste staff account")
name = input("Full name: ").strip()
email = input("Email: ").strip().lower()
role = input("Role (Authority/Collector): ").strip().title()
if role not in {"Authority", "Collector"}:
    raise SystemExit("Role must be Authority or Collector.")
password = getpass("Password (at least 8 characters): ")
if len(password) < 8:
    raise SystemExit("Password must contain at least 8 characters.")
try:
    create_user(name, email, generate_password_hash(password), role)
    print(f"Created {role} account for {email}. You can now sign in at /login.")
except Exception as error:
    print("Could not create account:", error)

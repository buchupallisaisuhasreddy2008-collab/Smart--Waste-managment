SMART WASTE - LOGIN UPGRADE
===========================

WHAT IS INCLUDED
----------------
- app.py: complete Flask backend with login, registration, sessions and server-side role checks.
- database.py: complete database setup and migration. Existing reports and pickups are preserved.
- login.html / login.css / login.js: login and resident registration page.
- index.html / style.css / script.js: your existing Smart Waste dashboard connected to authenticated accounts.
- create_staff.py: terminal utility to create Authority and Collector accounts.
- smartwaste.db and uploads/: your existing project data and uploaded images.
- requirements.txt and .env.example.

IMPORTANT SECURITY STEP
-----------------------
The old .env file was deliberately NOT copied into this package because it contained a Gmail app password. Revoke that exposed Gmail app password in your Google Account, then generate a new one if you still want email notifications.

INSTALL / RUN (WINDOWS + VS CODE)
---------------------------------
1. Extract this ZIP into a folder.
2. Open that extracted folder in VS Code.
3. Open Terminal > New Terminal.
4. If you already have a working virtual environment, activate it. Otherwise run:
       py -m venv venv
       .\venv\Scripts\activate
5. Install the dependencies:
       pip install -r requirements.txt
6. Create your local environment file:
       copy .env.example .env
   Open .env and set SECRET_KEY to a long random value. For local testing, keep COOKIE_SECURE=false.
   Email fields can stay blank if you do not need pickup email notifications. If you do need them, enter the NEW Gmail app password, not the exposed old one.
7. Start the project:
       python app.py
8. Open this address in your browser:
       http://127.0.0.1:5000
   You will be sent to the login page. Register a Resident account there.

CREATE AUTHORITY AND COLLECTOR LOGINS
-------------------------------------
Resident registration is public. Authority and Collector roles cannot be selected on the public signup page.
To create a staff account:
1. Stop Flask with Ctrl+C.
2. In the same VS Code terminal, run:
       python create_staff.py
3. Enter the staff member's name, email, role (Authority or Collector), and password.
4. Run the app again with:
       python app.py
5. Sign in through the same login page using that staff account.

ROLE PERMISSIONS
----------------
Resident:
- View the garbage hotspot map and reports.
- Submit garbage reports.
- Request household waste pickup.

Authority:
- View reports.
- Start cleanup and upload the after-cleaning photo to mark a report cleaned.

Collector:
- View household pickup requests.
- Accept requests and mark them completed.

DATABASE NOTE
-------------
The included smartwaste.db is your existing database. The app automatically creates the users table on startup and does not delete existing reports or pickup requests. Keep a backup of smartwaste.db before making future database changes.

DEPLOYMENT NOTE
---------------
This package is intended for local development/demo use. Before public deployment, use HTTPS and set COOKIE_SECURE=true, set a strong unique SECRET_KEY, configure production hosting, and add production-grade CSRF protection, rate limiting, backups and account recovery.

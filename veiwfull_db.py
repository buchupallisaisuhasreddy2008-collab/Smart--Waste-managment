
import sqlite3

# Connect to your database
conn = sqlite3.connect("smartwaste.db")
cursor = conn.cursor()

# Display all tables
cursor.execute("SELECT name FROM sqlite_master WHERE type='table'")

tables = cursor.fetchall()

print("TABLES IN DATABASE:")
for table in tables:
    print(table[0])

# Display all records from each table
for table in tables:
    table_name = table[0]

    print("\nTABLE:", table_name)

    cursor.execute(f'SELECT * FROM "{table_name}"')

    rows = cursor.fetchall()

    for row in rows:
        print(row)

conn.close()

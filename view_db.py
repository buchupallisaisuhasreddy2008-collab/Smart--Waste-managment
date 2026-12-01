import sqlite3
from tkinter import INSERT

conn = sqlite3.connect("smartwaste.db")
cursor = conn.cursor()
# cursor.execute("select * from reports")
# reports=cursor.fetchall()

# print(reports,"\n")

# cursor.execute('Update reports SET status = "In Progress" where id=1') 
# cursor.execute("select * from reports")
# reports = cursor.fetchall()

# print(reports,"\n")

cursor.execute("DELETE from reports where id=3")

cursor.execute("select * from reports")
reports = cursor.fetchall()
print(reports)


conn.close()
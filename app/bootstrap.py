"""Create the first manager account. Run: python -m app.bootstrap"""
import getpass
from sqlalchemy import select
from app.database import Base, engine, SessionLocal
from app.models import User
from app.security import hash_password

def main():
    Base.metadata.create_all(bind=engine)
    email = input("Manager email: ").strip().lower()
    password = getpass.getpass("Manager password (min 8 chars): ")
    if len(password) < 8:
        raise SystemExit("Password must contain at least 8 characters")
    db = SessionLocal()
    try:
        if db.scalar(select(User).where(User.email == email)):
            raise SystemExit("This email already exists")
        user = User(email=email, password_hash=hash_password(password), role="manager")
        db.add(user); db.commit()
        print(f"Manager account created: {email}")
    finally:
        db.close()

if __name__ == "__main__":
    main()

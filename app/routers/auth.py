from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import User
from app.schemas import UserCreate, TokenOut, UserOut, LoginIn
from app.security import hash_password, verify_password, create_access_token, get_current_user, require_manager

router = APIRouter(prefix="/api/auth", tags=["auth"])

@router.post("/register", response_model=UserOut, status_code=201)
def register(data: UserCreate, db: Session = Depends(get_db)):
    # Public registration is restricted to employee accounts; managers are provisioned by an administrator.
    if data.role != "employee":
        raise HTTPException(403, "Manager accounts must be created by an existing manager")
    if db.scalar(select(User).where(User.email == data.email)):
        raise HTTPException(409, "Email is already registered")
    user = User(email=data.email.lower(), password_hash=hash_password(data.password), role="employee")
    db.add(user); db.commit(); db.refresh(user)
    return user

@router.post("/login", response_model=TokenOut)
def login(data: LoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == data.email.lower()))
    if not user or not verify_password(data.password, user.password_hash):
        raise HTTPException(401, "Incorrect email or password")
    if not user.is_active:
        raise HTTPException(403, "Account is disabled")
    return TokenOut(access_token=create_access_token(user.id, user.role))

@router.post("/users/manager", response_model=UserOut, status_code=201)
def create_manager(data: UserCreate, db: Session = Depends(get_db), manager=Depends(require_manager)):
    if db.scalar(select(User).where(User.email == data.email.lower())):
        raise HTTPException(409, "Email is already registered")
    user = User(email=data.email.lower(), password_hash=hash_password(data.password), role="manager")
    db.add(user); db.commit(); db.refresh(user)
    return user

@router.get("/me", response_model=UserOut)
def me(user=Depends(get_current_user)):
    return user

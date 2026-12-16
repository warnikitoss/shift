from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import Employee, User
from app.schemas import EmployeeCreate, EmployeeUpdate, EmployeeOut
from app.security import require_manager, get_current_user

router = APIRouter(prefix="/api/employees", tags=["employees"])

@router.get("", response_model=list[EmployeeOut])
def list_employees(db: Session = Depends(get_db), user=Depends(get_current_user)):
    if user.role == "employee":
        if not user.employee: return []
        return [user.employee]
    return db.scalars(select(Employee).order_by(Employee.name)).all()

@router.post("", response_model=EmployeeOut, status_code=201)
def create_employee(data: EmployeeCreate, db: Session = Depends(get_db), _=Depends(require_manager)):
    if data.user_id:
        user = db.get(User, data.user_id)
        if not user or user.role != "employee" or user.employee:
            raise HTTPException(400, "user_id must reference an unlinked employee account")
    employee = Employee(**data.model_dump())
    db.add(employee); db.commit(); db.refresh(employee)
    return employee

@router.get("/{employee_id}", response_model=EmployeeOut)
def get_employee(employee_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    employee = db.get(Employee, employee_id)
    if not employee: raise HTTPException(404, "Employee not found")
    if user.role == "employee" and (not user.employee or user.employee.id != employee_id):
        raise HTTPException(403, "Not allowed")
    return employee

@router.patch("/{employee_id}", response_model=EmployeeOut)
def update_employee(employee_id: int, data: EmployeeUpdate, db: Session = Depends(get_db), _=Depends(require_manager)):
    employee = db.get(Employee, employee_id)
    if not employee: raise HTTPException(404, "Employee not found")
    changes = data.model_dump(exclude_unset=True)
    if "user_id" in changes and changes["user_id"] is not None:
        linked = db.get(User, changes["user_id"])
        if not linked or linked.role != "employee" or (linked.employee and linked.employee.id != employee_id):
            raise HTTPException(400, "Invalid employee user account")
    for key, value in changes.items(): setattr(employee, key, value)
    db.commit(); db.refresh(employee)
    return employee

@router.delete("/{employee_id}", status_code=204)
def delete_employee(employee_id: int, db: Session = Depends(get_db), _=Depends(require_manager)):
    employee = db.get(Employee, employee_id)
    if not employee: raise HTTPException(404, "Employee not found")
    db.delete(employee); db.commit()

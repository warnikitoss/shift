from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload
from app.database import get_db
from app.models import Shift, Employee, Assignment
from app.schemas import ShiftCreate, ShiftUpdate, ShiftOut, AssignmentIn
from app.security import require_manager, get_current_user
from app.services import validate_assignment

router = APIRouter(prefix="/api", tags=["shifts"])

@router.get("/shifts", response_model=list[ShiftOut])
def list_shifts(start_date: date | None = None, end_date: date | None = None,
                db: Session = Depends(get_db), user=Depends(get_current_user)):
    q = select(Shift).order_by(Shift.shift_date, Shift.start_time)
    if start_date: q = q.where(Shift.shift_date >= start_date)
    if end_date: q = q.where(Shift.shift_date <= end_date)
    shifts = db.scalars(q).all()
    if user.role == "employee":
        if not user.employee: return []
        assigned_ids = set(db.scalars(select(Assignment.shift_id).where(Assignment.employee_id == user.employee.id)).all())
        shifts = [s for s in shifts if s.id in assigned_ids]
    return shifts

@router.post("/shifts", response_model=ShiftOut, status_code=201)
def create_shift(data: ShiftCreate, db: Session = Depends(get_db), _=Depends(require_manager)):
    shift = Shift(**data.model_dump())
    db.add(shift); db.commit(); db.refresh(shift)
    return shift

@router.patch("/shifts/{shift_id}", response_model=ShiftOut)
def update_shift(shift_id: int, data: ShiftUpdate, db: Session = Depends(get_db), _=Depends(require_manager)):
    shift = db.get(Shift, shift_id)
    if not shift: raise HTTPException(404, "Shift not found")
    for key, value in data.model_dump(exclude_unset=True).items(): setattr(shift, key, value)
    if shift.end_time <= shift.start_time: raise HTTPException(400, "Shift end_time must be after start_time")
    db.commit(); db.refresh(shift)
    return shift

@router.delete("/shifts/{shift_id}", status_code=204)
def delete_shift(shift_id: int, db: Session = Depends(get_db), _=Depends(require_manager)):
    shift = db.get(Shift, shift_id)
    if not shift: raise HTTPException(404, "Shift not found")
    db.delete(shift); db.commit()

@router.post("/shifts/{shift_id}/assignments", status_code=201)
def assign_employee(shift_id: int, data: AssignmentIn, db: Session = Depends(get_db), _=Depends(require_manager)):
    shift, employee = db.get(Shift, shift_id), db.get(Employee, data.employee_id)
    if not shift: raise HTTPException(404, "Shift not found")
    if not employee: raise HTTPException(404, "Employee not found")
    validate_assignment(db, employee, shift)
    assignment = Assignment(shift_id=shift_id, employee_id=employee.id, source="manual")
    db.add(assignment); db.commit(); db.refresh(assignment)
    return {"id": assignment.id, "shift_id": shift_id, "employee_id": employee.id, "employee_name": employee.name, "source": assignment.source}

@router.delete("/shifts/{shift_id}/assignments/{employee_id}", status_code=204)
def unassign_employee(shift_id: int, employee_id: int, db: Session = Depends(get_db), _=Depends(require_manager)):
    assignment = db.scalar(select(Assignment).where(Assignment.shift_id == shift_id, Assignment.employee_id == employee_id))
    if not assignment: raise HTTPException(404, "Assignment not found")
    db.delete(assignment); db.commit()

@router.get("/shifts/{shift_id}/assignments")
def list_assignments(shift_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    shift = db.get(Shift, shift_id)
    if not shift: raise HTTPException(404, "Shift not found")
    rows = db.scalars(select(Assignment).where(Assignment.shift_id == shift_id)).all()
    if user.role == "employee":
        rows = [a for a in rows if user.employee and a.employee_id == user.employee.id]
    return [{"id": a.id, "shift_id": a.shift_id, "employee_id": a.employee_id,
             "employee_name": a.employee.name, "source": a.source} for a in rows]

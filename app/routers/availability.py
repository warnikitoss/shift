from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import Employee, Availability
from app.schemas import AvailabilityIn, AvailabilityOut
from app.security import get_current_user, require_manager

router = APIRouter(prefix="/api", tags=["availability"])

def authorize_employee(employee_id, user):
    if user.role == "employee" and (not user.employee or user.employee.id != employee_id):
        raise HTTPException(403, "You can only manage your own availability")

@router.get("/employees/{employee_id}/availability", response_model=list[AvailabilityOut])
def get_availability(employee_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    authorize_employee(employee_id, user)
    if not db.get(Employee, employee_id): raise HTTPException(404, "Employee not found")
    return db.scalars(select(Availability).where(Availability.employee_id == employee_id).order_by(Availability.weekday)).all()

@router.put("/employees/{employee_id}/availability", response_model=list[AvailabilityOut])
def set_availability(employee_id: int, items: list[AvailabilityIn], db: Session = Depends(get_db), user=Depends(get_current_user)):
    authorize_employee(employee_id, user)
    if user.role != "manager" and user.role != "employee": raise HTTPException(403, "Not allowed")
    if not db.get(Employee, employee_id): raise HTTPException(404, "Employee not found")
    for weekday in range(7):
        intervals = sorted([x for x in items if x.weekday == weekday], key=lambda x: x.start_time)
        for a, b in zip(intervals, intervals[1:]):
            if a.end_time > b.start_time:
                raise HTTPException(400, f"Overlapping availability intervals on weekday {weekday}")
    db.query(Availability).filter(Availability.employee_id == employee_id).delete()
    rows = [Availability(employee_id=employee_id, **item.model_dump()) for item in items]
    db.add_all(rows); db.commit()
    return db.scalars(select(Availability).where(Availability.employee_id == employee_id).order_by(Availability.weekday)).all()

@router.delete("/availability/{availability_id}", status_code=204)
def delete_availability(availability_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    item = db.get(Availability, availability_id)
    if not item: raise HTTPException(404, "Availability not found")
    authorize_employee(item.employee_id, user)
    db.delete(item); db.commit()

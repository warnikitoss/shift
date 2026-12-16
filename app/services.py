from datetime import date, datetime, timedelta
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload
from fastapi import HTTPException
from app.models import Employee, Shift, Assignment, Availability

def shift_hours(shift: Shift) -> float:
    return (datetime.combine(shift.shift_date, shift.end_time) -
            datetime.combine(shift.shift_date, shift.start_time)).total_seconds() / 3600

def overlaps(a_start, a_end, b_start, b_end) -> bool:
    return a_start < b_end and b_start < a_end

def validate_assignment(db: Session, employee: Employee, shift: Shift, ignore_assignment_id: int | None = None):
    if not employee.is_active:
        raise HTTPException(400, "Employee is inactive")
    if shift.required_position and employee.position.lower() != shift.required_position.lower():
        raise HTTPException(400, f"Employee must have position: {shift.required_position}")
    day_availability = db.scalars(select(Availability).where(
        Availability.employee_id == employee.id,
        Availability.weekday == shift.shift_date.weekday()
    )).all()
    if not any(a.start_time <= shift.start_time and a.end_time >= shift.end_time for a in day_availability):
        raise HTTPException(400, "Employee is not available for the entire shift")
    existing = db.scalars(select(Assignment).options(joinedload(Assignment.shift)).where(
        Assignment.employee_id == employee.id
    )).unique().all()
    for assignment in existing:
        if assignment.id == ignore_assignment_id:
            continue
        other = assignment.shift
        if other.shift_date == shift.shift_date and overlaps(
            shift.start_time, shift.end_time, other.start_time, other.end_time
        ):
            raise HTTPException(400, "Employee already has an overlapping shift")
    week_start = shift.shift_date - timedelta(days=shift.shift_date.weekday())
    week_end = week_start + timedelta(days=7)
    weekly = db.scalars(select(Assignment).options(joinedload(Assignment.shift)).where(
        Assignment.employee_id == employee.id
    )).unique().all()
    used = sum(shift_hours(a.shift) for a in weekly
               if week_start <= a.shift.shift_date < week_end and a.id != ignore_assignment_id)
    if used + shift_hours(shift) > employee.max_hours_per_week:
        raise HTTPException(400, f"Weekly limit exceeded ({employee.max_hours_per_week} hours)")
    count = db.scalar(select(Assignment).where(
        Assignment.shift_id == shift.id, Assignment.employee_id == employee.id
    ))
    if count and count.id != ignore_assignment_id:
        raise HTTPException(400, "Employee is already assigned to this shift")
    assigned_count = db.query(Assignment).filter(Assignment.shift_id == shift.id).count()
    if assigned_count >= shift.required_employees:
        raise HTTPException(400, "Shift is already fully staffed")

def week_bounds(week_start: date):
    monday = week_start - timedelta(days=week_start.weekday())
    return monday, monday + timedelta(days=7)

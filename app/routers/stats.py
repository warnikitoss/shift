from datetime import date
from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload
from app.database import get_db
from app.models import Employee, Shift, Assignment
from app.security import get_current_user, require_manager
from app.services import week_bounds, shift_hours

router = APIRouter(prefix="/api/stats", tags=["statistics"])

@router.get("/weekly")
def weekly_stats(week_start: date, db: Session = Depends(get_db), _=Depends(require_manager)):
    monday, sunday = week_bounds(week_start)
    employees = db.scalars(select(Employee).where(Employee.is_active.is_(True))).all()
    shifts = db.scalars(select(Shift).options(joinedload(Shift.assignments).joinedload(Assignment.employee))
        .where(Shift.shift_date >= monday, Shift.shift_date < sunday)).unique().all()
    by_employee = {e.id: {"employee_id": e.id, "name": e.name, "hours": 0.0, "shifts": 0} for e in employees}
    complete = 0
    for s in shifts:
        if len(s.assignments) >= s.required_employees: complete += 1
        for a in s.assignments:
            if a.employee_id in by_employee:
                by_employee[a.employee_id]["hours"] += shift_hours(s)
                by_employee[a.employee_id]["shifts"] += 1
    return {"week_start": monday, "total_shifts": len(shifts), "fully_staffed_shifts": complete,
            "unfilled_shifts": len(shifts)-complete, "employees": list(by_employee.values())}

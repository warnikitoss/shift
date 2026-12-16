import json
from datetime import timedelta
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload
from app.database import get_db
from app.models import Schedule, Shift, Assignment
from app.schemas import GenerateIn, ScheduleOut, PublishOut
from app.security import require_manager, get_current_user
from app.optimizer import generate_schedule
from app.services import week_bounds

router = APIRouter(prefix="/api/schedules", tags=["schedules"])

def serialize_schedule(db, schedule):
    monday, sunday = week_bounds(schedule.week_start)
    shifts = db.scalars(select(Shift).options(joinedload(Shift.assignments).joinedload(Assignment.employee))
                        .where(Shift.shift_date >= monday, Shift.shift_date < sunday)
                        .order_by(Shift.shift_date, Shift.start_time)).unique().all()
    assignments, uncovered = [], []
    for s in shifts:
        for a in s.assignments:
            assignments.append({"shift_id": s.id, "date": s.shift_date.isoformat(),
                "start_time": s.start_time.isoformat(), "end_time": s.end_time.isoformat(),
                "employee_id": a.employee_id, "employee_name": a.employee.name, "source": a.source})
        if len(s.assignments) < s.required_employees:
            uncovered.append({"shift_id": s.id, "date": s.shift_date.isoformat(),
                "required": s.required_employees, "assigned": len(s.assignments),
                "missing": s.required_employees-len(s.assignments)})
    return {"id": schedule.id, "week_start": schedule.week_start, "status": schedule.status,
            "created_at": schedule.created_at, "assignments": assignments,
            "uncovered_shifts": uncovered, "warnings": []}

@router.post("/generate", response_model=ScheduleOut, status_code=201)
def generate(data: GenerateIn, db: Session = Depends(get_db), user=Depends(require_manager)):
    monday, _ = week_bounds(data.week_start)
    try:
        created, uncovered = generate_schedule(db, monday, data.replace_existing_generated)
        schedule = Schedule(week_start=monday, status="draft", created_by=user.id,
                            result_json=json.dumps({"created": created, "uncovered": uncovered}))
        db.add(schedule); db.commit(); db.refresh(schedule)
        return serialize_schedule(db, schedule)
    except RuntimeError as exc:
        db.rollback()
        raise HTTPException(503, str(exc))
    except Exception:
        db.rollback()
        raise

@router.get("/{schedule_id}", response_model=ScheduleOut)
def get_schedule(schedule_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    schedule = db.get(Schedule, schedule_id)
    if not schedule: raise HTTPException(404, "Schedule not found")
    if user.role == "employee":
        # Employees can only view published schedules.
        if schedule.status != "published": raise HTTPException(403, "Schedule is not published")
    return serialize_schedule(db, schedule)

@router.post("/{schedule_id}/publish", response_model=PublishOut)
def publish_schedule(schedule_id: int, db: Session = Depends(get_db), user=Depends(require_manager)):
    schedule = db.get(Schedule, schedule_id)
    if not schedule: raise HTTPException(404, "Schedule not found")
    schedule.status = "published"
    db.commit(); db.refresh(schedule)
    return {"id": schedule.id, "status": schedule.status}

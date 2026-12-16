from datetime import datetime
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload
from app.models import Employee, Shift, Assignment
from app.services import shift_hours, week_bounds

def generate_schedule(db: Session, week_start, replace_existing_generated=True):
    """Solve weekly employee-to-shift assignment. Hard constraints are enforced by the model."""
    try:
        from ortools.sat.python import cp_model
    except ImportError as exc:
        raise RuntimeError("OR-Tools is not installed. Install requirements.txt") from exc

    monday, sunday = week_bounds(week_start)
    shifts = db.scalars(select(Shift).options(joinedload(Shift.assignments).joinedload(Assignment.employee))
                        .where(Shift.shift_date >= monday, Shift.shift_date < sunday)
                        .order_by(Shift.shift_date, Shift.start_time)).unique().all()
    employees = db.scalars(select(Employee).where(Employee.is_active.is_(True))).all()
    if replace_existing_generated:
        for shift in shifts:
            for a in list(shift.assignments):
                if a.source == "generated":
                    db.delete(a)
        db.flush()
        shifts = db.scalars(select(Shift).options(joinedload(Shift.assignments))
                            .where(Shift.shift_date >= monday, Shift.shift_date < sunday)).unique().all()

    # Existing manual assignments are fixed and count toward capacity/hours.
    fixed = {e.id: [] for e in employees}
    fixed_hours = {e.id: 0 for e in employees}
    for s in shifts:
        for a in s.assignments:
            fixed.setdefault(a.employee_id, []).append(s)
            fixed_hours[a.employee_id] = fixed_hours.get(a.employee_id, 0) + shift_hours(s)

    model = cp_model.CpModel()
    x = {}
    availability_by_employee = {}
    for e in employees:
        availability_by_employee[e.id] = db.scalars(select(__import__("app.models", fromlist=["Availability"]).Availability)
            .where(__import__("app.models", fromlist=["Availability"]).Availability.employee_id == e.id)).all()

    for s in shifts:
        current_ids = {a.employee_id for a in s.assignments}
        for e in employees:
            if e.id in current_ids:
                continue
            if s.required_position and e.position.lower() != s.required_position.lower():
                continue
            avail = availability_by_employee[e.id]
            if not any(a.weekday == s.shift_date.weekday() and a.start_time <= s.start_time and a.end_time >= s.end_time for a in avail):
                continue
            x[(e.id, s.id)] = model.NewBoolVar(f"e{e.id}_s{s.id}")

    # Fill remaining places exactly where possible; unmet staffing is represented with slack.
    slack = {}
    for s in shifts:
        vars_for_shift = [var for (eid, sid), var in x.items() if sid == s.id]
        already = len(s.assignments)
        needed = max(0, s.required_employees - already)
        slack[s.id] = model.NewIntVar(0, needed, f"unfilled_{s.id}")
        model.Add(sum(vars_for_shift) + slack[s.id] == needed)

    # No employee can work overlapping shifts.
    for e in employees:
        pairs = [(sid, var) for (eid, sid), var in x.items() if eid == e.id]
        for i in range(len(pairs)):
            for j in range(i + 1, len(pairs)):
                s1 = next(s for s in shifts if s.id == pairs[i][0])
                s2 = next(s for s in shifts if s.id == pairs[j][0])
                if s1.shift_date == s2.shift_date and s1.start_time < s2.end_time and s2.start_time < s1.end_time:
                    model.Add(pairs[i][1] + pairs[j][1] <= 1)
        hours_vars = []
        for sid, var in pairs:
            s = next(s for s in shifts if s.id == sid)
            hours_vars.append(int(round(shift_hours(s) * 2)) * var)
        max_half_hours = max(0, int(e.max_hours_per_week * 2) - int(round(fixed_hours.get(e.id, 0) * 2)))
        model.Add(sum(hours_vars) <= max_half_hours)

        # Prefer fair workload: penalize deviations from target when target is specified.
    penalties = []
    for e in employees:
        assigned_half_hours = sum(
            int(round(shift_hours(next(s for s in shifts if s.id == sid)) * 2)) * var
            for (eid, sid), var in x.items() if eid == e.id
        )
        target = e.target_hours_per_week if e.target_hours_per_week is not None else min(e.max_hours_per_week, 20)
        target_half = max(0, int(target * 2) - int(round(fixed_hours.get(e.id, 0) * 2)))
        dev = model.NewIntVar(0, 336, f"target_deviation_{e.id}")
        # Заменяем AddAbsEquality на два линейных ограничения:
        # dev >= assigned - target  и  dev >= target - assigned.
        # При минимизации dev это даёт dev = |assigned - target|,
        # но работает через обычные линейные ограничения и не ломает presolve.
        model.Add(dev >= assigned_half_hours - target_half)
        model.Add(dev >= target_half - assigned_half_hours)
        penalties.append(dev)

    # Unfilled positions are much more costly than target-hour deviations.
    model.Minimize(sum(slack.values()) * 10000 + sum(penalties))
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 10.0
    solver.parameters.num_search_workers = 8
    validation_error = model.Validate()
    if validation_error:
        raise RuntimeError(f"Invalid scheduling model: {validation_error}")

    status = solver.Solve(model)

    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        raise RuntimeError(
            f"Could not solve the scheduling model. "
            f"Status: {solver.StatusName(status)}. "
            f"Stats: {solver.ResponseStats()}"
        )

    created = []
    for (eid, sid), var in x.items():
        if solver.Value(var):
            a = Assignment(employee_id=eid, shift_id=sid, source="generated")
            db.add(a)
            created.append({"shift_id": sid, "employee_id": eid, "source": "generated"})
    db.flush()
    uncovered = []
    for s in shifts:
        assigned = db.query(Assignment).filter(Assignment.shift_id == s.id).count()
        if assigned < s.required_employees:
            uncovered.append({"shift_id": s.id, "date": s.shift_date.isoformat(),
                              "required": s.required_employees, "assigned": assigned,
                              "missing": s.required_employees - assigned})
    return created, uncovered

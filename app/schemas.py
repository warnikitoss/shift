from datetime import date, time, datetime
from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator
from typing import Optional

class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    role: str = "employee"
    @model_validator(mode="after")
    def valid_role(self):
        if self.role not in ("manager", "employee"):
            raise ValueError("role must be manager or employee")
        return self

class LoginIn(BaseModel):
    email: EmailStr
    password: str

class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"

class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    email: EmailStr
    role: str
    is_active: bool

class EmployeeCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    position: str = Field(default="Employee", max_length=100)
    max_hours_per_week: int = Field(default=40, ge=1, le=168)
    target_hours_per_week: Optional[int] = Field(default=None, ge=0, le=168)
    user_id: Optional[int] = None

class EmployeeUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=160)
    position: Optional[str] = Field(default=None, max_length=100)
    max_hours_per_week: Optional[int] = Field(default=None, ge=1, le=168)
    target_hours_per_week: Optional[int] = Field(default=None, ge=0, le=168)
    is_active: Optional[bool] = None
    user_id: Optional[int] = None

class EmployeeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    position: str
    max_hours_per_week: int
    target_hours_per_week: Optional[int]
    is_active: bool
    user_id: Optional[int]

class AvailabilityIn(BaseModel):
    weekday: int = Field(ge=0, le=6)
    start_time: time
    end_time: time
    @model_validator(mode="after")
    def valid_interval(self):
        if self.end_time <= self.start_time:
            raise ValueError("Availability end_time must be after start_time")
        return self

class AvailabilityOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    employee_id: int
    weekday: int
    start_time: time
    end_time: time

class ShiftCreate(BaseModel):
    shift_date: date
    start_time: time
    end_time: time
    required_employees: int = Field(default=1, ge=1, le=100)
    required_position: Optional[str] = None
    notes: Optional[str] = None
    @model_validator(mode="after")
    def valid_interval(self):
        if self.end_time <= self.start_time:
            raise ValueError("Shift end_time must be after start_time; overnight shifts are not supported in MVP")
        return self

class ShiftUpdate(BaseModel):
    shift_date: Optional[date] = None
    start_time: Optional[time] = None
    end_time: Optional[time] = None
    required_employees: Optional[int] = Field(default=None, ge=1, le=100)
    required_position: Optional[str] = None
    notes: Optional[str] = None

class ShiftOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    shift_date: date
    start_time: time
    end_time: time
    required_employees: int
    required_position: Optional[str]
    notes: Optional[str]

class AssignmentIn(BaseModel):
    employee_id: int

class AssignmentOut(BaseModel):
    id: int
    shift_id: int
    employee_id: int
    employee_name: str
    source: str

class GenerateIn(BaseModel):
    week_start: date
    replace_existing_generated: bool = True

class ScheduleOut(BaseModel):
    id: int
    week_start: date
    status: str
    created_at: datetime
    assignments: list[dict]
    uncovered_shifts: list[dict]
    warnings: list[str] = []

class PublishOut(BaseModel):
    id: int
    status: str

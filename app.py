import os
import uvicorn
from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import create_engine, Column, Integer, String, text
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker, Session
from typing import List, Optional
from datetime import datetime

# --- 1. DATABASE CONFIGURATION ---
CLOUD_DB_URL = os.environ.get("DATABASE_URL")

if CLOUD_DB_URL:
    if CLOUD_DB_URL.startswith("mysql://"):
        CLOUD_DB_URL = CLOUD_DB_URL.replace("mysql://", "mysql+pymysql://", 1)
        
    engine = create_engine(CLOUD_DB_URL)
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    print("🚀 Connected to Cloud Database!")
else:
    BASE_DIR = os.path.dirname(os.path.abspath(__file__))
    SQLALCHEMY_DATABASE_URL = f"sqlite:///{os.path.join(BASE_DIR, 'vinathletics.db')}"
    engine = create_engine(SQLALCHEMY_DATABASE_URL, connect_args={"check_same_thread": False})
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    print("🏠 Connected to Local SQLite Database.")

Base = declarative_base()

# --- 2. DATABASE MODELS ---
class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    username = Column(String, unique=True, index=True)
    password = Column(String)
    name = Column(String)
    role = Column(String)

class Member(Base):
    __tablename__ = "members"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String)
    email = Column(String)
    phone = Column(String, default="")
    plan = Column(String)
    joined_date = Column(String)
    status = Column(String, default="Active")
    assigned_program = Column(String, default="None") 
    completed_workouts = Column(String, default="") 
    expiry_date = Column(String, default="") # NEW

class Program(Base):
    __tablename__ = "programs"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String)
    difficulty = Column(String)
    duration = Column(Integer)
    letter = Column(String)
    color = Column(String)
    status = Column(String)
    workouts = Column(String, default="") 

class Attendance(Base):
    __tablename__ = "attendance"
    id = Column(Integer, primary_key=True, index=True)
    username = Column(String) 
    date = Column(String)     
    time = Column(String)     
    status = Column(String)   

class Activity(Base):
    __tablename__ = "activities"
    id = Column(Integer, primary_key=True, index=True)
    username = Column(String) 
    action = Column(String)   
    details = Column(String)  
    date = Column(String)
    time = Column(String)

Base.metadata.create_all(bind=engine)

# --- 3. PYDANTIC SCHEMAS ---
class UserLogin(BaseModel):
    username: str
    password: str

class UserCreate(BaseModel):
    username: str
    password: str
    name: str
    role: str

class MemberCreate(BaseModel):
    name: str
    email: str
    phone: str 
    plan: str
    joined_date: str
    expiry_date: str = "" # NEW
    status: str
    username: str 
    password: str 

class RenewUpdate(BaseModel):
    new_expiry_date: str # NEW

class ProgramCreate(BaseModel):
    name: str
    difficulty: str
    duration: int
    letter: str
    color: str
    status: str
    workouts: str = "" 

class ProgramUpdate(BaseModel): 
    name: str
    difficulty: str
    duration: int
    workouts: str

class ProgressUpdate(BaseModel): 
    completed_workouts: str

class AttendanceOut(BaseModel):
    id: int
    username: str
    date: str
    time: str
    status: str
    class Config:
        orm_mode = True

class AttendanceCreate(BaseModel):
    username: str

class ActivityOut(BaseModel):
    id: int
    username: str
    action: str
    details: str
    date: str
    time: str
    class Config:
        orm_mode = True

# --- 4. APP CONFIG ---
app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

def log_activity(db: Session, username: str, action: str, details: str = ""):
    now = datetime.now()
    new_log = Activity(
        username=username,
        action=action,
        details=details,
        date=now.strftime("%b %d, %Y"),
        time=now.strftime("%I:%M %p")
    )
    db.add(new_log)
    db.commit()

# --- 5. ENDPOINTS ---
@app.post("/auth/login")
def login(user_in: UserLogin, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == user_in.username).first()
    if not user or user.password != user_in.password:
        raise HTTPException(status_code=401, detail="Invalid credentials")
    return {"success": True, "user": {"name": user.name, "role": user.role, "username": user.username}}

@app.post("/auth/register")
def register(user_in: UserCreate, user: str = "System", db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.username == user_in.username).first()
    if existing:
        raise HTTPException(status_code=400, detail="Username taken")
    new_user = User(username=user_in.username, password=user_in.password, name=user_in.name, role=user_in.role)
    db.add(new_user)
    db.commit()
    log_activity(db, user, "Created Account", f"@{user_in.username} ({user_in.role})")
    return {"message": "User created"}

@app.get("/activities", response_model=List[ActivityOut])
def get_activities(limit: int = 15, db: Session = Depends(get_db)):
    if limit == 0:
        return db.query(Activity).order_by(Activity.id.desc()).all()
    return db.query(Activity).order_by(Activity.id.desc()).limit(limit).all()

@app.get("/attendance/{username}", response_model=List[AttendanceOut])
def get_attendance(username: str, db: Session = Depends(get_db)):
    return db.query(Attendance).filter(Attendance.username == username).order_by(Attendance.id.desc()).all()

@app.post("/attendance/checkin")
def check_in(data: AttendanceCreate, db: Session = Depends(get_db)):
    now = datetime.now()
    date_str = now.strftime("%b %d, %Y")
    time_str = now.strftime("%I:%M %p")

    existing = db.query(Attendance).filter(
        Attendance.username == data.username,
        Attendance.date == date_str
    ).first()
    
    if existing:
        raise HTTPException(status_code=400, detail="You already have a check-in request today!")

    new_log = Attendance(
        username=data.username,
        date=date_str,
        time=time_str,
        status="Pending"
    )
    db.add(new_log)
    db.commit()
    db.refresh(new_log)
    
    log_activity(db, data.username, "Requested Check-in", "Waiting for admin approval")
    return new_log

@app.get("/attendance/pending/all", response_model=List[AttendanceOut])
def get_pending_attendance(db: Session = Depends(get_db)):
    return db.query(Attendance).filter(Attendance.status == "Pending").order_by(Attendance.id.desc()).all()

@app.put("/attendance/{record_id}/approve")
def approve_attendance(record_id: int, user: str = "System", db: Session = Depends(get_db)):
    record = db.query(Attendance).filter(Attendance.id == record_id).first()
    if record:
        record.status = "Present"
        db.commit()
        log_activity(db, user, "Approved Check-in", f"Approved entry for @{record.username}")
        return {"message": "Approved"}
    raise HTTPException(status_code=404, detail="Record not found")

@app.put("/attendance/{record_id}/reject")
def reject_attendance(record_id: int, user: str = "System", db: Session = Depends(get_db)):
    record = db.query(Attendance).filter(Attendance.id == record_id).first()
    if record:
        record.status = "Rejected"
        db.commit()
        log_activity(db, user, "Rejected Check-in", f"Rejected entry for @{record.username}")
        return {"message": "Rejected"}
    raise HTTPException(status_code=404, detail="Record not found")

@app.get("/members/self/{username}")
def get_self_member(username: str, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == username).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    member = db.query(Member).filter(Member.name == user.name).first()
    if not member:
        raise HTTPException(status_code=404, detail="Member profile not linked")
    return member

@app.get("/members")
def read_members(db: Session = Depends(get_db)):
    return db.query(Member).order_by(Member.id.desc()).all()

@app.post("/members")
def create_member(member: MemberCreate, user: str = "System", db: Session = Depends(get_db)):
    existing_user = db.query(User).filter(User.username == member.username).first()
    if existing_user:
        raise HTTPException(status_code=400, detail="Username already taken!")
        
    db_member = Member(
        name=member.name,
        email=member.email,
        phone=member.phone,
        plan=member.plan,
        joined_date=member.joined_date,
        expiry_date=member.expiry_date, # NEW
        status=member.status
    )
    db.add(db_member)
    
    new_user = User(
        username=member.username,
        password=member.password,
        name=member.name,
        role="member" 
    )
    db.add(new_user)
    
    db.commit()
    db.refresh(db_member)
    log_activity(db, user, "Added Member", f"{member.name} (Account: @{member.username})")
    return db_member

@app.put("/members/{member_id}/renew")
def renew_member(member_id: int, data: RenewUpdate, user: str = "System", db: Session = Depends(get_db)):
    member = db.query(Member).filter(Member.id == member_id).first()
    if member:
        member.expiry_date = data.new_expiry_date
        db.commit()
        log_activity(db, user, "Renewed Membership", f"{member.name} extended to {data.new_expiry_date}")
        return {"message": "Renewed"}
    raise HTTPException(status_code=404, detail="Member not found")

@app.put("/members/{member_id}/program")
def assign_program(member_id: int, program_name: str, user: str = "System", db: Session = Depends(get_db)):
    member = db.query(Member).filter(Member.id == member_id).first()
    if member:
        member.assigned_program = program_name
        db.commit()
        log_activity(db, user, "Assigned Program", f"{program_name} to {member.name}")
    return {"message": "Program assigned"}

@app.put("/members/{member_id}/archive")
def archive_member(member_id: int, user: str = "System", db: Session = Depends(get_db)):
    member = db.query(Member).filter(Member.id == member_id).first()
    if member:
        member.status = "Archived"
        db.commit()
        log_activity(db, user, "Archived Member", member.name)
    return {"message": "Archived"}

@app.put("/members/{member_id}/restore")
def restore_member(member_id: int, user: str = "System", db: Session = Depends(get_db)):
    member = db.query(Member).filter(Member.id == member_id).first()
    if member:
        member.status = "Active"
        db.commit()
        log_activity(db, user, "Restored Member", member.name)
    return {"message": "Restored"}

@app.delete("/members/{member_id}")
def delete_member(member_id: int, user: str = "System", db: Session = Depends(get_db)):
    member = db.query(Member).filter(Member.id == member_id).first()
    if member:
        db.delete(member)
        db.commit()
        log_activity(db, user, "Deleted Member", member.name)
    return {"message": "Deleted"}

@app.put("/members/{username}/progress")
def update_progress(username: str, data: ProgressUpdate, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == username).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    member = db.query(Member).filter(Member.name == user.name).first()
    if not member:
        raise HTTPException(status_code=404, detail="Member profile not linked")
        
    member.completed_workouts = data.completed_workouts
    db.commit()
    return {"message": "Progress saved successfully"}

@app.get("/programs")
def read_programs(db: Session = Depends(get_db)):
    return db.query(Program).all()

@app.post("/programs")
def create_program(program: ProgramCreate, user: str = "System", db: Session = Depends(get_db)):
    db_prog = Program(**program.dict())
    db.add(db_prog)
    db.commit()
    db.refresh(db_prog)
    log_activity(db, user, "Created Program", program.name)
    return db_prog

@app.put("/programs/{program_id}")
def update_program(program_id: int, program_data: ProgramUpdate, user: str = "System", db: Session = Depends(get_db)):
    prog = db.query(Program).filter(Program.id == program_id).first()
    if not prog:
        raise HTTPException(status_code=404, detail="Program not found")
    prog.name = program_data.name
    prog.difficulty = program_data.difficulty
    prog.duration = program_data.duration
    prog.workouts = program_data.workouts
    db.commit()
    log_activity(db, user, "Updated Program", prog.name)
    return {"message": "Program updated"}

@app.delete("/programs/{program_id}")
def delete_program(program_id: int, user: str = "System", db: Session = Depends(get_db)):
    prog = db.query(Program).filter(Program.id == program_id).first()
    if prog:
        db.delete(prog)
        db.commit()
        log_activity(db, user, "Deleted Program", prog.name)
    return {"message": "Program deleted"}

class UserOut(BaseModel):
    id: int
    username: str
    name: str
    role: str
    class Config:
        orm_mode = True

@app.get("/users", response_model=List[UserOut])
def get_users(db: Session = Depends(get_db)):
    return db.query(User).all()

@app.delete("/users/{user_id}")
def delete_user(user_id: int, user: str = "System", db: Session = Depends(get_db)):
    deleted_user = db.query(User).filter(User.id == user_id).first()
    if not deleted_user:
        raise HTTPException(status_code=404, detail="User not found")
    if deleted_user.username == "admin": 
        raise HTTPException(status_code=400, detail="Cannot delete the default Admin")
    username_backup = deleted_user.username
    db.delete(deleted_user)
    db.commit()
    log_activity(db, user, "Deleted Account", f"@{username_backup}")
    return {"message": "User deleted"}

@app.on_event("startup")
def startup_event():
    db = SessionLocal()
    
    try:
        db.execute(text('ALTER TABLE members ADD COLUMN assigned_program VARCHAR DEFAULT "None"'))
        db.commit()
    except Exception:
        db.rollback() 
        
    try:
        db.execute(text('ALTER TABLE members ADD COLUMN phone VARCHAR DEFAULT ""'))
        db.commit()
    except Exception:
        db.rollback()

    try:
        db.execute(text('ALTER TABLE programs ADD COLUMN workouts VARCHAR DEFAULT ""'))
        db.commit()
    except Exception:
        db.rollback()

    try:
        db.execute(text('ALTER TABLE members ADD COLUMN completed_workouts VARCHAR DEFAULT ""'))
        db.commit()
    except Exception:
        db.rollback()

    # NEW EXpiry Date column update
    try:
        db.execute(text('ALTER TABLE members ADD COLUMN expiry_date VARCHAR DEFAULT ""'))
        db.commit()
    except Exception:
        db.rollback()

    admin = db.query(User).filter(User.username == "admin").first()
    if not admin:
        default_admin = User(username="admin", password="123", name="System Admin", role="admin")
        db.add(default_admin)
        db.commit()
    db.close()

if __name__ == "__main__":
    uvicorn.run("app:app", host="0.0.0.0", port=8000, reload=True)
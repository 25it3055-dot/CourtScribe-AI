from sqlalchemy import Column, DateTime, Integer, String, Text
from sqlalchemy.sql import func
from .database import Base


class CourtSession(Base):
    __tablename__ = "court_sessions"

    id = Column(Integer, primary_key=True, index=True)
    case_number = Column(String(120), nullable=False)
    language = Column(String(32), default="auto")
    transcript = Column(Text, default="")
    audio_path = Column(String(500), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
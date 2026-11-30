from pydantic import BaseModel, Field

class SessionCreate(BaseModel):
    case_number: str = Field(min_length=1, max_length=120)
    language: str = "auto"

class TranscriptUpdate(BaseModel):
    transcript: str

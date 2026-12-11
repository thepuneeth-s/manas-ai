from fastapi import APIRouter
from pydantic import BaseModel, EmailStr

router = APIRouter()


class AuthResponse(BaseModel):
    success: bool
    message: str


@router.post('/login', response_model=AuthResponse)
def login(email: EmailStr, password: str) -> AuthResponse:
    return AuthResponse(success=True, message=f'Login scaffold ready for {email}')


@router.post('/register', response_model=AuthResponse)
def register(email: EmailStr, password: str) -> AuthResponse:
    return AuthResponse(success=True, message=f'Registration scaffold ready for {email}')

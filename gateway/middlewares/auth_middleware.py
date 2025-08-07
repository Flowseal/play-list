import os
import jwt

from jwt import InvalidTokenError, ExpiredSignatureError
from fastapi import Request, HTTPException

from models.auth import Role

class AuthMiddleware:
  def __init__(self, role: Role = None):
    self.role = role

  async def __call__(self, request: Request) -> str:
    access_token = request.cookies.get("access_token")

    if not access_token:
        raise HTTPException(status_code=401, detail="User not authenticated")
    
    try:
        secret_key = os.getenv("JWT_SECRET_KEY")
        payload = jwt.decode(access_token, secret_key, algorithms=["HS256"])
        
        if payload.get("type") != "access":
            raise HTTPException(status_code=401, detail="Invalid token type")
                
    except ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token has expired")
    except InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")
    
    if self.role is not None and payload.get("role") != self.role.value:
        raise HTTPException(status_code=403, detail="User not authorized")

    return payload.get("user_id")
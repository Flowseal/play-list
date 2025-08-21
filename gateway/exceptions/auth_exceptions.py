from fastapi import HTTPException

class AuthenticationError(HTTPException):
    def __init__(self, detail: str = "Authentication failed"):
        super().__init__(status_code=401, detail=detail)

class AuthorizationError(HTTPException):
    def __init__(self, detail: str = "User not authorized"):
        super().__init__(status_code=403, detail=detail)

class TokenError(AuthenticationError):
    def __init__(self, detail: str = "Invalid token"):
        super().__init__(detail=detail)

class ExpiredTokenError(AuthenticationError):
    def __init__(self, detail: str = "Token has expired"):
        super().__init__(detail=detail)

class ProviderNotFoundError(HTTPException):
    def __init__(self, provider_name: str):
        super().__init__(
            status_code=404, 
            detail=f"Provider {provider_name} not found or inactive"
        )

class InvalidStateError(HTTPException):
    def __init__(self, detail: str = "Invalid or missing state parameter"):
        super().__init__(status_code=400, detail=detail)

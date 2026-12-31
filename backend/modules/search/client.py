import httpx


def create_client() -> httpx.AsyncClient:
    return httpx.AsyncClient(
        headers={"User-Agent": "Collections/1.0 (pet.flowseal.ru)"},
        limits=httpx.Limits(max_connections=24, max_keepalive_connections=16),
        timeout=httpx.Timeout(12, connect=5),
    )

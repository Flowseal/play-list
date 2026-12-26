import logging

from models.auth import AuthProvider
from settings import Settings

logger = logging.getLogger(__name__)

DEFAULTS = {
    "discord": {
        "image_url": "https://cdn.prod.website-files.com/6257adef93867e50d84d30e2/66e3d80db9971f10a9757c99_Symbol.svg",
        "auth_endpoint": "https://discord.com/oauth2/authorize",
        "token_endpoint": "https://discord.com/api/oauth2/token",
        "user_endpoint": "https://discord.com/api/v10/users/@me",
        "scopes": "identify email",
        "id_field": "id",
        "username_field": "global_name",
        "email_field": "email",
        "avatar_field": "avatar",
    },
    "twitch": {
        "image_url": "https://cdn-icons-png.flaticon.com/128/2111/2111668.png",
        "auth_endpoint": "https://id.twitch.tv/oauth2/authorize",
        "token_endpoint": "https://id.twitch.tv/oauth2/token",
        "user_endpoint": "https://api.twitch.tv/helix/users",
        "scopes": "user:read:email",
        "id_field": "data.0.id",
        "username_field": "data.0.display_name",
        "email_field": "data.0.email",
        "avatar_field": "data.0.profile_image_url",
    },
}


def resolve_providers(stored: list[AuthProvider], config: Settings) -> dict[str, AuthProvider]:
    """Apply explicit overrides in memory. Keep Mongo IDs for existing accounts."""
    by_name = {provider.name: provider for provider in stored}
    active = {name: provider for name, provider in by_name.items() if provider.is_active}
    for name, defaults in DEFAULTS.items():
        prefix = f"oidc_{name}_"
        enabled = getattr(config, prefix + "enabled")
        if enabled is None:
            continue
        active.pop(name, None)
        if not enabled:
            continue
        client_id = getattr(config, prefix + "client_id").strip()
        secret = getattr(config, prefix + "secret").get_secret_value().strip()
        if not client_id or not secret:
            logger.warning("Skipping %s: both CLIENT_ID and SECRET are required", name)
            continue
        active[name] = AuthProvider(
            id=by_name[name].id if name in by_name else None,
            name=name,
            client_id=client_id,
            client_secret=secret,
            **defaults,
        )
    return active

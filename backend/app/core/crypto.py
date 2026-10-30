from functools import lru_cache

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import settings


class SecretDecryptionError(Exception):
    """Raised when a stored secret cannot be decrypted with the configured encryption key."""


@lru_cache(maxsize=1)
def _get_fernet() -> Fernet:
    """
    Build the Fernet cipher from the configured settings encryption key.

    Returns:
        Fernet instance.

    Raises:
        RuntimeError: When settings_encryption_key is not configured.
    """
    if not settings.settings_encryption_key:
        raise RuntimeError("SETTINGS_ENCRYPTION_KEY is not configured.")
    return Fernet(settings.settings_encryption_key.encode("ascii"))


def encrypt_secret(plaintext: str) -> str:
    """
    Encrypt a secret for storage; empty strings are stored as empty strings.

    Parameters:
        plaintext: Secret value.

    Returns:
        Fernet token string, or an empty string for empty input.
    """
    if not plaintext:
        return ""
    return _get_fernet().encrypt(plaintext.encode("utf-8")).decode("ascii")


def decrypt_secret(token: str) -> str:
    """
    Decrypt a stored secret; empty strings decrypt to empty strings.

    Parameters:
        token: Fernet token produced by encrypt_secret.

    Returns:
        The plaintext secret.

    Raises:
        SecretDecryptionError: When the token is invalid or was encrypted with a different key.
    """
    if not token:
        return ""
    try:
        return _get_fernet().decrypt(token.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError) as exc:
        raise SecretDecryptionError("Stored secret cannot be decrypted with SETTINGS_ENCRYPTION_KEY.") from exc

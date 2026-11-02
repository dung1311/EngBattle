import re
import time

from cloudinary.utils import api_sign_request
from fastapi import HTTPException, status

from app.core.config import settings

CLOUDINARY_NOT_CONFIGURED_MESSAGE = "Hệ thống chưa cấu hình Cloudinary. Vui lòng liên hệ quản trị viên."


def get_writing_image_folder() -> str:
    """
    Build the Cloudinary folder holding writing prompt images.

    Returns:
        Folder path in the form "<cloudinary_folder>/<writing_image_subfolder>".
    """
    return f"{settings.cloudinary_folder}/{settings.writing_image_subfolder}"


def is_writing_image_url(url: str) -> bool:
    """
    Check whether a URL is an image delivered from the configured cloud inside the writing image folder.

    Parameters:
        url: Candidate image URL.

    Returns:
        True when the URL matches "<delivery_base>/<cloud_name>/image/upload/[v<version>/]<writing_folder>/<file>".
    """
    pattern = (
        rf"^{re.escape(settings.cloudinary_delivery_base_url)}/"
        rf"{re.escape(settings.cloudinary_cloud_name)}/image/upload/"
        rf"(?:v\d+/)?{re.escape(get_writing_image_folder())}/[^\s?#]+$"
    )
    return re.match(pattern, url) is not None


def build_writing_image_upload_signature() -> dict[str, str | int]:
    """
    Sign a direct browser upload of one writing prompt image to Cloudinary.

    Returns:
        Dict with upload_url, api_key, timestamp, signature, folder, allowed_formats and max_file_bytes;
        the browser posts file, api_key, timestamp, signature, folder and allowed_formats to upload_url.

    Raises:
        HTTPException: 503 when the Cloudinary cloud name, API key or API secret is not configured.
    """
    if not (settings.cloudinary_cloud_name and settings.cloudinary_api_key and settings.cloudinary_api_secret):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=CLOUDINARY_NOT_CONFIGURED_MESSAGE,
        )
    params_to_sign: dict[str, str | int] = {
        "timestamp": int(time.time()),
        "folder": get_writing_image_folder(),
        "allowed_formats": settings.writing_image_allowed_formats,
    }
    signature = api_sign_request(params_to_sign, settings.cloudinary_api_secret)
    return {
        **params_to_sign,
        "upload_url": f"{settings.cloudinary_upload_api_base_url}/{settings.cloudinary_cloud_name}/image/upload",
        "api_key": settings.cloudinary_api_key,
        "signature": signature,
        "max_file_bytes": settings.writing_image_max_bytes,
    }

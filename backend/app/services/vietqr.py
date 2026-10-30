import base64
import logging
import urllib.parse
from typing import Any, Optional
import httpx
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm.attributes import flag_modified

from app.core.crypto import decrypt_secret, encrypt_secret
from app.models.setting import SystemSetting

logger = logging.getLogger("engbattle.services.vietqr")

VIETQR_SETTING_KEY = "vietqr_payment_settings"
VIETQR_GENERATE_URL = "https://api.vietqr.io/v2/generate"
VIETQR_DEFAULT_TEMPLATE = "compact2"


class VietQRService:
    """
    Enterprise-grade service to generate Napas VietQR codes securely on the server-side.
    Guarantees bank account immutability and protects credentials from client exposure.
    """

    @staticmethod
    async def get_config(db: AsyncSession) -> dict[str, Any]:
        """
        Fetch the VietQR settings stored in the database.

        Parameters:
            db: Active database session.

        Returns:
            Configuration dictionary with decrypted client_id and api_key; fields missing from the database
            record are empty strings and the QR template defaults to VIETQR_DEFAULT_TEMPLATE.

        Raises:
            SecretDecryptionError: When stored credentials cannot be decrypted.
        """
        stmt = select(SystemSetting).where(SystemSetting.key == VIETQR_SETTING_KEY)
        res = await db.execute(stmt)
        record = res.scalar_one_or_none()
        val = record.value if record and isinstance(record.value, dict) else {}

        return {
            "client_id": decrypt_secret(val.get("client_id") or ""),
            "api_key": decrypt_secret(val.get("api_key") or ""),
            "bank_bin": str(val.get("bank_bin") or ""),
            "bank_name": val.get("bank_name") or "",
            "account_no": str(val.get("account_no") or ""),
            "account_name": val.get("account_name") or "",
            "template": val.get("template") or VIETQR_DEFAULT_TEMPLATE,
        }

    @staticmethod
    async def save_config(db: AsyncSession, config: dict[str, Any]) -> dict[str, Any]:
        """Save updated VietQR banking config to DB, encrypting client_id and api_key."""
        config = {
            **config,
            "client_id": encrypt_secret(config.get("client_id") or ""),
            "api_key": encrypt_secret(config.get("api_key") or ""),
        }
        stmt = select(SystemSetting).where(SystemSetting.key == VIETQR_SETTING_KEY)
        res = await db.execute(stmt)
        record = res.scalar_one_or_none()

        if record:
            record.value = config
            flag_modified(record, "value")
        else:
            record = SystemSetting(
                key=VIETQR_SETTING_KEY,
                value=config,
                description="VietQR API credentials and destination bank account",
            )
            db.add(record)

        await db.commit()
        return await VietQRService.get_config(db)

    @staticmethod
    def is_configured(cfg: dict[str, Any]) -> bool:
        """Check if destination bank account is fully configured."""
        return bool(
            cfg.get("account_no") and str(cfg["account_no"]).strip()
            and cfg.get("account_name") and str(cfg["account_name"]).strip()
            and cfg.get("bank_bin") and str(cfg["bank_bin"]).strip()
        )

    @staticmethod
    async def generate_qr(
        db: AsyncSession,
        amount: int,
        order_code: str,
    ) -> dict[str, Any]:
        """
        Generates a VietQR for a specific payment order.
        Returns a dictionary with banking info, qr_data_url, and qr_code_text.
        Raises ValueError if bank account is not configured.
        """
        cfg = await VietQRService.get_config(db)

        if not VietQRService.is_configured(cfg):
            raise ValueError(
                "Hệ thống thanh toán chưa được cấu hình tài khoản ngân hàng nhận tiền. "
                "Vui lòng liên hệ Admin để cấu hình tài khoản VietQR trước khi thanh toán."
            )

        account_no = cfg["account_no"].strip()
        account_name = cfg["account_name"].strip().upper()
        bank_bin = cfg["bank_bin"].strip()
        bank_name = cfg["bank_name"].strip() or "Ngân hàng thụ hưởng"
        template = cfg["template"]
        client_id = cfg.get("client_id", "").strip()
        api_key = cfg.get("api_key", "").strip()

        qr_data_url: Optional[str] = None
        qr_code_text: Optional[str] = None

        # Try official VietQR API v2 if credentials are provided
        if client_id and api_key:
            headers = {
                "x-client-id": client_id,
                "x-api-key": api_key,
                "Content-Type": "application/json",
            }
            body = {
                "accountNo": account_no,
                "accountName": account_name,
                "acqId": int(bank_bin) if bank_bin.isdigit() else bank_bin,
                "amount": amount,
                "addInfo": order_code,
                "template": template,
            }

            try:
                async with httpx.AsyncClient(timeout=10.0) as client:
                    resp = await client.post(VIETQR_GENERATE_URL, headers=headers, json=body)
                if resp.status_code == 200:
                    data = resp.json()
                    if data.get("code") == "00" and "data" in data:
                        qr_data_url = data["data"].get("qrDataURL")
                        qr_code_text = data["data"].get("qrCode")
                        logger.info("VietQR API generated QR successfully for order %s", order_code)
                    else:
                        logger.warning(
                            "VietQR API returned error: %s - %s",
                            data.get("code"),
                            data.get("desc"),
                        )
                else:
                    logger.warning("VietQR API HTTP %d: %s", resp.status_code, resp.text[:200])
            except (httpx.HTTPError, ValueError) as e:
                logger.error("Error connecting to VietQR API: %s", e)

            if not qr_data_url:
                logger.warning(
                    "VietQR API v2 failed for order %s; falling back to VietQR Quicklink image.",
                    order_code,
                )

        # Generate Quicklink data URL if API v2 response is unavailable
        if not qr_data_url:
            encoded_name = urllib.parse.quote(account_name)
            encoded_info = urllib.parse.quote(order_code)
            quicklink_url = (
                f"https://img.vietqr.io/image/{bank_bin}-{account_no}-{template}.png"
                f"?amount={amount}&addInfo={encoded_info}&accountName={encoded_name}"
            )

            try:
                async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
                    img_resp = await client.get(quicklink_url)
                if img_resp.status_code == 200:
                    content_type = img_resp.headers.get("content-type", "image/png").split(";")[0]
                    b64_content = base64.b64encode(img_resp.content).decode("ascii")
                    qr_data_url = f"data:{content_type};base64,{b64_content}"
                else:
                    logger.warning(
                        "Quicklink image HTTP %d for order %s, using direct URL.",
                        img_resp.status_code,
                        order_code,
                    )
                    qr_data_url = quicklink_url
            except httpx.HTTPError as e:
                logger.warning("Could not fetch Quicklink image, using direct URL: %s", e)
                qr_data_url = quicklink_url

        return {
            "bank_bin": bank_bin,
            "bank_name": bank_name,
            "account_no": account_no,
            "account_name": account_name,
            "amount": amount,
            "order_code": order_code,
            "qr_data_url": qr_data_url,
            "qr_code_text": qr_code_text,
        }

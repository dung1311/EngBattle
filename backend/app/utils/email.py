import asyncio
import logging
import smtplib
from email.message import EmailMessage

from app.core.config import settings

logger = logging.getLogger(__name__)


class EmailDeliveryError(Exception):
    """Raised when an email cannot be delivered through SMTP."""


def _send_smtp_email_sync(to_email: str, subject: str, html_content: str, text_content: str) -> None:
    """
    Send an email via SMTP with TLS.

    Parameters:
        to_email: Recipient address.
        subject: Email subject.
        html_content: HTML body.
        text_content: Plain-text body.

    Raises:
        EmailDeliveryError: When SMTP credentials are missing or the SMTP server rejects the message.
    """
    if not settings.smtp_user or not settings.smtp_password:
        raise EmailDeliveryError("SMTP_USER or SMTP_PASSWORD is not configured.")

    msg = EmailMessage()
    msg["Subject"] = subject
    from_name = settings.smtp_from_name or "EngBattle"
    from_email = settings.smtp_from_email or settings.smtp_user
    msg["From"] = f"{from_name} <{from_email}>"
    msg["To"] = to_email

    msg.set_content(text_content)
    msg.add_alternative(html_content, subtype="html")

    try:
        if settings.smtp_port == 465:
            with smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=10) as server:
                server.login(settings.smtp_user, settings.smtp_password)
                server.send_message(msg)
        else:
            with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as server:
                if settings.smtp_use_tls:
                    server.starttls()
                server.login(settings.smtp_user, settings.smtp_password)
                server.send_message(msg)
        logger.info("Email successfully sent to %s", to_email)
    except (smtplib.SMTPException, OSError) as e:
        raise EmailDeliveryError(f"SMTP delivery to {to_email} failed: {e}") from e


async def send_otp_email(to_email: str, otp: str) -> None:
    """
    Send the branded account verification OTP email.

    Raises:
        EmailDeliveryError: When the email cannot be delivered.
    """
    subject = f"[{settings.app_name}] Mã xác thực tài khoản của bạn"
    
    text_content = (
        f"Chào bạn,\n\n"
        f"Mã OTP xác thực tài khoản EngBattle của bạn là: {otp}\n"
        f"Mã này có hiệu lực trong vòng {settings.otp_expired_minutes} phút.\n"
        f"Nếu bạn không thực hiện yêu cầu này, vui lòng bỏ qua email.\n\n"
        f"Trân trọng,\nĐội ngũ EngBattle"
    )

    html_content = f"""
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="utf-8">
        <style>
            body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; }}
            .container {{ max-width: 500px; margin: 0 auto; background: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; padding: 32px; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); }}
            .header {{ text-align: center; margin-bottom: 24px; }}
            .title {{ font-size: 22px; font-weight: 700; color: #1e293b; margin: 0; }}
            .subtitle {{ font-size: 14px; color: #64748b; margin-top: 6px; }}
            .otp-box {{ background: #eff6ff; border: 1.5px dashed #3b82f6; border-radius: 10px; padding: 18px; text-align: center; margin: 24px 0; }}
            .otp-code {{ font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #1d4ed8; font-family: monospace; }}
            .note {{ font-size: 13px; color: #64748b; line-height: 1.6; text-align: center; }}
            .footer {{ text-align: center; margin-top: 32px; font-size: 12px; color: #94a3b8; border-top: 1px solid #f1f5f9; padding-top: 16px; }}
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header">
                <h1 class="title">EngBattle</h1>
                <p class="subtitle">Xác thực tài khoản của bạn</p>
            </div>
            <p style="font-size: 14px; color: #334155;">Chào bạn,</p>
            <p style="font-size: 14px; color: #334155; line-height: 1.5;">
                Cảm ơn bạn đã tham gia <strong>EngBattle</strong>. Sử dụng mã OTP dưới đây để hoàn tất việc đăng ký tài khoản:
            </p>
            <div class="otp-box">
                <div class="otp-code">{otp}</div>
            </div>
            <p class="note">
                Mã xác thực có hiệu lực trong vòng <strong>{settings.otp_expired_minutes} phút</strong>.<br>
                Không chia sẻ mã này với bất kỳ ai để bảo vệ tài khoản.
            </p>
            <div class="footer">
                &copy; EngBattle. Đấu trường tiếng Anh trực tuyến.
            </div>
        </div>
    </body>
    </html>
    """

    await asyncio.to_thread(_send_smtp_email_sync, to_email, subject, html_content, text_content)


async def send_forgot_password_otp_email(to_email: str, otp: str) -> None:
    """
    Send the branded password reset OTP email.

    Raises:
        EmailDeliveryError: When the email cannot be delivered.
    """
    subject = f"[{settings.app_name}] Mã xác thực đặt lại mật khẩu"

    text_content = (
        f"Chào bạn,\n\n"
        f"Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản EngBattle ({to_email}).\n"
        f"Mã OTP xác thực của bạn là: {otp}\n"
        f"Mã này có hiệu lực trong vòng {settings.otp_expired_minutes} phút.\n\n"
        f"Nếu bạn không thực hiện yêu cầu này, vui lòng bỏ qua email. Mật khẩu hiện tại của bạn vẫn an toàn.\n\n"
        f"Trân trọng,\nĐội ngũ EngBattle"
    )

    html_content = f"""
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="utf-8">
        <style>
            body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; }}
            .container {{ max-width: 500px; margin: 0 auto; background: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; padding: 32px; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); }}
            .header {{ text-align: center; margin-bottom: 24px; }}
            .title {{ font-size: 22px; font-weight: 700; color: #1e293b; margin: 0; }}
            .subtitle {{ font-size: 14px; color: #ef4444; margin-top: 6px; font-weight: 600; }}
            .otp-box {{ background: #fef2f2; border: 1.5px dashed #ef4444; border-radius: 10px; padding: 18px; text-align: center; margin: 24px 0; }}
            .otp-code {{ font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #dc2626; font-family: monospace; }}
            .note {{ font-size: 13px; color: #64748b; line-height: 1.6; text-align: center; }}
            .footer {{ text-align: center; margin-top: 32px; font-size: 12px; color: #94a3b8; border-top: 1px solid #f1f5f9; padding-top: 16px; }}
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header">
                <h1 class="title">EngBattle</h1>
                <p class="subtitle">Yêu cầu đặt lại mật khẩu</p>
            </div>
            <p style="font-size: 14px; color: #334155;">Chào bạn,</p>
            <p style="font-size: 14px; color: #334155; line-height: 1.5;">
                Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản liên kết với email <strong>{to_email}</strong>.
                Sử dụng mã OTP dưới đây để tiến hành thiết lập mật khẩu mới:
            </p>
            <div class="otp-box">
                <div class="otp-code">{otp}</div>
            </div>
            <p class="note">
                Mã xác thực có hiệu lực trong vòng <strong>{settings.otp_expired_minutes} phút</strong>.<br>
                Nếu bạn không gửi yêu cầu này, vui lòng bỏ qua email. Mật khẩu của bạn sẽ không bị thay đổi.
            </p>
            <div class="footer">
                &copy; EngBattle. Đấu trường tiếng Anh trực tuyến.
            </div>
        </div>
    </body>
    </html>
    """

    await asyncio.to_thread(_send_smtp_email_sync, to_email, subject, html_content, text_content)


"""Envío de correos del sistema por Gmail (SMTP con STARTTLS).

La cuenta llega por entorno: ``CORREO_USUARIO`` (la dirección de Gmail) y
``CORREO_CLAVE`` (su contraseña de aplicación; los espacios con que Gmail la
muestra se ignoran). Sin ellas no se envía nada y quien llama ofrece otro
camino. Nunca se registra el contenido del mensaje.
"""
import logging
import os
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr

logger = logging.getLogger(__name__)

SMTP_HOST = 'smtp.gmail.com'
SMTP_PORT = 587
TIMEOUT_SECONDS = 15


def _account():
    user = (os.environ.get('CORREO_USUARIO') or '').strip()
    password = (os.environ.get('CORREO_CLAVE') or '').replace(' ', '').strip()
    return user, password


def configured():
    user, password = _account()
    return bool(user and password)


def send(to, subject, text):
    """``True`` si Gmail aceptó el mensaje."""
    user, password = _account()
    if not user or not password:
        logger.warning('mail_not_configured', extra={'subject': subject})
        return False
    message = EmailMessage()
    message['From'] = formataddr((os.environ.get('CORREO_REMITENTE') or 'TSM Core', user))
    message['To'] = to
    message['Subject'] = subject
    message.set_content(text)
    try:
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=TIMEOUT_SECONDS) as server:
            server.starttls(context=ssl.create_default_context())
            server.login(user, password)
            server.send_message(message)
        return True
    except (smtplib.SMTPException, OSError) as error:
        logger.warning('mail_send_failed', extra={'subject': subject, 'error': type(error).__name__})
        return False

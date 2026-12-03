"""Transport for LearnPlay account emails via the Brevo transactional API."""
from html import escape
import json
from time import sleep
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def reset_mail_enabled(config):
    sender = config['PASSWORD_RESET_FROM_EMAIL']
    try:
        origin = urlsplit(config['PUBLIC_APP_ORIGIN'])
        return bool(
            config['BREVO_API_KEY'] and '@' in sender and not any(c.isspace() for c in sender)
            and origin.scheme == 'https' and origin.hostname and origin.username is None
            and not (origin.path or origin.query or origin.fragment)
        )
    except ValueError:
        return False


def send_reset_email(key, sender, recipient, link, expires_minutes):
    send_account_email(
        key, sender, recipient, link, expires_minutes,
        'Redefina sua senha no LearnPlay', 'Redefinir minha senha',
        'Recebemos uma solicitação para redefinir sua senha no LearnPlay.',
        retry_transient=True,
    )


def send_registration_email(key, sender, recipient, link, expires_minutes):
    send_account_email(
        key, sender, recipient, link, expires_minutes,
        'Confirme seu e-mail no LearnPlay', 'Confirmar e-mail e criar conta',
        'Abra o link para confirmar seu e-mail e concluir o cadastro no LearnPlay.',
    )


def send_account_email(key, sender, recipient, link, expires_minutes, subject, action, intro, retry_transient=False):
    expiration = (
        f'O link expira em {expires_minutes} minutos e pode ser usado uma vez. '
        'Se você não fez essa solicitação, ignore esta mensagem.'
    )
    payload = {
        'sender': {'name': 'LearnPlay', 'email': sender},
        'to': [{'email': recipient}],
        'subject': subject,
        'textContent': f'{intro}\n\n{action}: {link}\n\n{expiration}',
        'htmlContent': (
            f'<p>{escape(intro)}</p>'
            f'<p><a href="{escape(link, quote=True)}">{escape(action)}</a></p>'
            f'<p>{escape(expiration)}</p>'
        ),
    }
    request = Request('https://api.brevo.com/v3/smtp/email', data=json.dumps(payload).encode(),
                      headers={'api-key': key, 'Content-Type': 'application/json',
                               'Accept': 'application/json'}, method='POST')
    opener = build_opener(NoRedirect)

    def deliver():
        with opener.open(request, timeout=5) as response:
            if response.status != 201:
                raise OSError('Brevo did not accept the email')

    try:
        deliver()
        return
    except HTTPError as error:
        if not retry_transient or error.code not in (500, 502, 503, 504):
            raise
    except (URLError, TimeoutError):
        if not retry_transient:
            raise
    sleep(0.5)
    deliver()

"""Transport for password-reset links via the Brevo transactional API."""
from html import escape
import json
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
    payload = {
        'sender': {'name': 'LearnPlay', 'email': sender},
        'to': [{'email': recipient}],
        'subject': 'Redefina sua senha no LearnPlay',
        'textContent': (
            f'Redefina sua senha neste endereço: {link}\n\n'
            f'O link expira em {expires_minutes} minutos e pode ser usado uma vez. '
            'Se você não solicitou a alteração, ignore esta mensagem.'
        ),
        'htmlContent': (
            '<p>Recebemos uma solicitação para redefinir sua senha no LearnPlay.</p>'
            f'<p><a href="{escape(link, quote=True)}">Redefinir minha senha</a></p>'
            f'<p>O link expira em {expires_minutes} minutos e pode ser usado uma vez. '
            'Se você não solicitou a alteração, ignore esta mensagem.</p>'
        ),
    }
    request = Request('https://api.brevo.com/v3/smtp/email', data=json.dumps(payload).encode(),
                      headers={'api-key': key, 'Content-Type': 'application/json',
                               'Accept': 'application/json'}, method='POST')
    with build_opener(NoRedirect).open(request, timeout=5) as response:
        if response.status != 201:
            raise OSError('Brevo did not accept the email')

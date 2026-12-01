"""Drain pending password-reset mail while the web service is running."""
from threading import Thread
from time import sleep


def post_worker_init(worker):
    from learnplay.app import drain_reset_email
    from learnplay.reset_mail import reset_mail_enabled

    app = worker.wsgi
    if not reset_mail_enabled(app.config):
        return

    def drain():
        while worker.alive:
            try:
                drain_reset_email(app)
            except Exception as error:
                app.logger.error('Falha na fila de recuperação de senha (%s)', type(error).__name__)
            sleep(15)

    Thread(target=drain, name='password-reset-mail', daemon=True).start()

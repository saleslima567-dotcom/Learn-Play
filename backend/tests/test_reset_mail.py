from contextlib import nullcontext
from types import SimpleNamespace
from urllib.error import HTTPError

import pytest

from learnplay import reset_mail


@pytest.mark.parametrize('status, tries', [(503, 2), (400, 1)])
def test_password_reset_retries_only_transient_http_errors(monkeypatch, status, tries):
    bodies = []

    def open_request(request, timeout):
        bodies.append(request.data)
        if len(bodies) == 1:
            raise HTTPError(request.full_url, status, 'Test response', None, None)
        return nullcontext(SimpleNamespace(status=201))

    monkeypatch.setattr(reset_mail, 'build_opener', lambda *_args: SimpleNamespace(open=open_request))
    monkeypatch.setattr(reset_mail, 'sleep', lambda _delay: None)
    args = ('fake-key', 'noreply@example.test', 'test@example.test', 'https://learnplay.example/', 30)
    if tries == 2:
        reset_mail.send_reset_email(*args)
    else:
        with pytest.raises(HTTPError):
            reset_mail.send_reset_email(*args)
    assert len(bodies) == tries
    assert all(body == bodies[0] for body in bodies)

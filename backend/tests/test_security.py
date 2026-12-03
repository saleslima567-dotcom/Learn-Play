import pytest
from learnplay.app import create_app, db, User, ServerSession, seed_demo_data, revoke_insecure_demo_sessions
from werkzeug.security import generate_password_hash
from datetime import datetime, timedelta, timezone

@pytest.fixture
def client(database_uri, monkeypatch):
    monkeypatch.delenv('RENDER', raising=False)
    app = create_app({'TESTING': True, 'SQLALCHEMY_DATABASE_URI': database_uri, 'SESSION_COOKIE_SECURE': False, 'TRUST_PROXY_HOPS': 0})
    with app.app_context():
        db.create_all()
        seed_demo_data()
    yield app.test_client()
    with app.app_context():
        db.drop_all()

def csrf(client):
    return client.get('/api/v1/auth/csrf').json['csrf_token']

def test_auth_throttle_by_account(client):
    token = csrf(client)
    for _ in range(10):
        response = client.post('/api/v1/auth/login', json={'email':'unknown@example.com','password':'wrong'}, headers={'X-CSRF-Token':token})
        assert response.status_code == 401
    response = client.post('/api/v1/auth/login', json={'email':'unknown@example.com','password':'wrong'}, headers={'X-CSRF-Token':token})
    assert response.status_code == 429
    assert 1 <= int(response.headers['Retry-After']) <= 600

def test_malformed_json_body_and_request_limit(client):
    token = csrf(client)
    headers = {'X-CSRF-Token':token}
    assert client.post('/api/v1/auth/register', json=['invalid'], headers=headers).status_code == 422
    assert client.post('/api/v1/auth/register', json={'name': 'Test', 'email': 'test@example.com','password': 'x'*140000}, headers=headers).status_code == 413
    assert client.post('/api/v1/auth/register', json={'name':{},'token':'A' * 43,'password':'long-test-password'}, headers=headers).status_code == 422

def test_api_headers(client):
    response = client.get('/api/v1/courses')
    assert response.headers['X-Frame-Options'] == 'DENY'
    assert "frame-ancestors 'none'" in response.headers['Content-Security-Policy']
    assert response.headers['Cache-Control'] == 'no-store'
    assert 'Cookie' in response.headers['Vary']

def test_public_default_denied_when_secure(client):
    client.application.config['SESSION_COOKIE_SECURE'] = True
    token = csrf(client)
    response = client.post('/api/v1/auth/login', json={'email':'admin@learnplay.local','password':'Admin123456!'}, headers={'X-CSRF-Token':token})
    assert response.status_code == 401

def test_seed_production_skips_public_passwords(database_uri, monkeypatch):
    for key in ('DEMO_STUDENT_PASSWORD','DEMO_INSTRUCTOR_PASSWORD','DEMO_ADMIN_PASSWORD'):
        monkeypatch.delenv(key, raising=False)
    app = create_app({'TESTING': True, 'SQLALCHEMY_DATABASE_URI':database_uri,'SESSION_COOKIE_SECURE':True})
    with app.app_context():
        db.create_all()
        seed_demo_data()
        assert User.query.count() == 0
        db.session.rollback()
        db.drop_all()


def test_existing_demo_admin_rotates_only_insecure_password(client, monkeypatch):
    from werkzeug.security import check_password_hash
    monkeypatch.setenv('DEMO_ADMIN_PASSWORD', 'Test-only-unique-admin-credential!')
    client.application.config['SESSION_COOKIE_SECURE'] = True
    with client.application.app_context():
        admin = User.query.filter_by(role='admin').first()
        student = User.query.filter_by(role='student').first()
        student.password_hash = generate_password_hash('Custom-test-student-password!', method='scrypt')
        db.session.commit()
        revoke_insecure_demo_sessions()
        assert check_password_hash(admin.password_hash, 'Test-only-unique-admin-credential!')
        assert check_password_hash(student.password_hash, 'Custom-test-student-password!')
        first_hash = admin.password_hash
        revoke_insecure_demo_sessions()
        assert admin.password_hash == first_hash


@pytest.fixture
def reset_client(client, monkeypatch):
    from importlib import import_module
    module = import_module('learnplay.app')
    sent = []
    monkeypatch.setattr(module, 'send_reset_email', lambda *args: sent.append(args))
    client.application.config.update(
        BREVO_API_KEY='mock-key', PASSWORD_RESET_FROM_EMAIL='test@example.com',
        PUBLIC_APP_ORIGIN='https://learnplay.example',
    )
    return client, sent


def reset_post(client, action, data, buffered=True):
    return client.post(f'/api/v1/auth/password-reset/{action}', json=data,
                       headers={'X-CSRF-Token': csrf(client)}, buffered=buffered)


def make_reset_account(client, registration_token, email):
    response = client.post('/api/v1/auth/register', headers={'X-CSRF-Token': csrf(client)}, json={
        'name': 'Conta de recuperação', 'token': registration_token(client, email), 'password': 'Original123!',
    })
    assert response.status_code == 201


def test_password_recovery_updates_login_and_revokes_sessions(reset_client, registration_token):
    from learnplay.app import PasswordReset

    client, sent = reset_client
    email = 'aluno-recuperacao@example.com'
    make_reset_account(client, registration_token, email)
    sender = client.application.test_client()
    missing = reset_post(sender, 'request', {'email': 'desconhecido@example.com'})
    known = reset_post(sender, 'request', {'email': email}, buffered=False)
    assert known.status_code == missing.status_code == 202
    assert known.json == missing.json
    assert not sent
    known.close()
    assert len(sent) == 1 and sent[0][2] == email
    link = sent[0][3]
    assert link.startswith('https://learnplay.example/redefinir-senha#token=')
    token = link.split('#token=')[1]
    assert token not in str(known.json)
    with client.application.app_context():
        reset = PasswordReset.query.one()
        assert len(reset.token_digest) == 64 and reset.token_digest != token

    rejected = reset_post(sender, 'confirm', {'token': token, 'password': 'Meu-PÁU123456!'})
    assert rejected.status_code == 422
    assert rejected.json['detail'] == 'Escolha uma senha sem termos ofensivos.'
    assert 'Meu-PÁU123456!' not in rejected.get_data(as_text=True)

    assert reset_post(sender, 'confirm', {'token': token, 'password': 'Nova123456!'}).status_code == 204
    assert client.get('/api/v1/me').status_code == 401
    assert reset_post(sender, 'confirm', {'token': token, 'password': 'Outra123456!'}).status_code == 400
    for password, status in [('Original123!', 401), ('Nova123456!', 200)]:
        response = sender.post('/api/v1/auth/login', headers={'X-CSRF-Token': csrf(sender)},
                               json={'email': email, 'password': password})
        assert response.status_code == status


def test_password_recovery_expiration_and_legacy_accounts(reset_client):
    from learnplay.app import PasswordReset

    client, sent = reset_client
    email = 'expira@example.com'
    with client.application.app_context():
        db.session.add(User(name='Conta anterior à confirmação', email=email,
                            password_hash=generate_password_hash('Original123!')))
        db.session.commit()
    assert reset_post(client, 'request', {'email': 'admin@learnplay.local'}).status_code == 202
    assert not sent
    assert reset_post(client, 'request', {'email': email}).status_code == 202
    token = sent[0][3].split('#token=')[1]
    with client.application.app_context():
        PasswordReset.query.one().expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
        db.session.commit()
    assert reset_post(client, 'confirm', {'token': token, 'password': 'Nova123456!'}).status_code == 400
    assert client.post('/api/v1/auth/password-reset/confirm', json={
        'token': token, 'password': 'Nova123456!',
    }).status_code == 403


def test_password_recovery_stays_disabled_without_email_provider(client):
    assert client.get('/api/v1/auth/password-reset/availability').json == {'enabled': False}
    assert reset_post(client, 'request', {'email': 'nao-existe@example.com'}).status_code == 503


@pytest.mark.parametrize(('field', 'value', 'message'), [
    ('password', 'Meu-PÁU12345!', 'Escolha uma senha sem termos ofensivos.'),
    ('password', 'Merda12345678!', 'Escolha uma senha sem termos ofensivos.'),
    ('password', 'Exemplo connard 123!', 'Escolha uma senha sem termos ofensivos.'),
])
def test_registration_rejects_offensive_new_credentials(client, registration_token, field, value, message):
    payload = {'name': 'João Pinto', 'token': registration_token(client, 'joao.pinto@example.test'), 'password': 'Pista Segura 283!'}
    headers = {'X-CSRF-Token': csrf(client)}
    rejected = client.post('/api/v1/auth/register', json={**payload, field: value}, headers=headers)
    assert rejected.status_code == 422
    assert rejected.json['detail'] == message
    assert value not in rejected.get_data(as_text=True)
    with client.application.app_context():
        assert User.query.filter_by(name=payload['name']).count() == 0
    assert client.post('/api/v1/auth/register', json=payload, headers=headers).status_code == 201


def test_moderation_keeps_existing_login(client, registration_token):
    email = 'meu.pau@example.test'
    password = 'Meu-Páu123456!'
    with client.application.app_context():
        db.session.add(User(name='Aluno antigo', email=email, password_hash=generate_password_hash(password)))
        db.session.commit()
    response = client.post('/api/v1/auth/login', json={'email': email, 'password': password},
                           headers={'X-CSRF-Token': csrf(client)})
    assert response.status_code == 200
    response = client.post('/api/v1/auth/register', headers={'X-CSRF-Token': csrf(client)}, json={
        'name': 'Pau Gasol', 'token': registration_token(client, 'pau.gasol@meupau.example'), 'password': 'Pista segura 456!',
    })
    assert response.status_code == 201


@pytest.fixture
def registration_client(client, monkeypatch):
    from importlib import import_module
    module = import_module('learnplay.app')
    sent = []
    monkeypatch.setattr(module, 'send_registration_email', lambda *args: sent.append(args))
    client.application.config.update(
        BREVO_API_KEY='mock-key', PASSWORD_RESET_FROM_EMAIL='test@example.com',
        PUBLIC_APP_ORIGIN='https://learnplay.example',
    )
    return client, sent


def request_registration(client, email, buffered=True):
    return client.post('/api/v1/auth/registration-email/request', json={'email': email},
                       headers={'X-CSRF-Token': csrf(client)}, buffered=buffered)


def finish_registration(client, token, **fields):
    data = {'token': token, 'name': 'Aluno de teste', 'password': 'Senha segura 123!', **fields}
    return client.post('/api/v1/auth/register', json=data, headers={'X-CSRF-Token': csrf(client)})


def test_registration_requires_access_to_inbox(registration_client):
    from learnplay.app import RegistrationEmail

    client, sent = registration_client
    email = 'Aluno+Curso@Example.com'
    known = request_registration(client, 'admin@learnplay.local')
    requested = request_registration(client, email, buffered=False)
    assert requested.status_code == known.status_code == 202
    assert requested.json == known.json
    assert not sent
    requested.close()
    _, _, address, link, ttl = sent[0]
    assert address == email.lower()
    assert link.startswith('https://learnplay.example/confirmar-email#token=') and ttl == 60
    token = link.split('#token=')[1]
    with client.application.app_context():
        assert not User.query.filter_by(email=email.lower()).first()
        assert RegistrationEmail.query.one().token_digest != token
    assert finish_registration(client, None, email=email).status_code == 400
    assert client.get('/api/v1/me').status_code == 401
    assert client.post('/api/v1/auth/register', json={'token': token}).status_code == 403

    other_browser = client.application.test_client()
    completed = finish_registration(other_browser, token, email='nao-confirmado@example.com')
    assert completed.status_code == 201
    assert completed.json['user']['email'] == email.lower()
    assert other_browser.get('/api/v1/me').status_code == 200
    assert client.get('/api/v1/me').status_code == 401
    assert finish_registration(client, token).status_code == 400
    with client.application.app_context():
        assert RegistrationEmail.query.count() == 0
        assert not User.query.filter_by(email='nao-confirmado@example.com').first()


def test_registration_resend_expiration_and_limits(registration_client):
    from learnplay.app import RegistrationEmail

    client, sent = registration_client
    email = 'aluno@example.com'
    assert request_registration(client, email).status_code == 202
    assert request_registration(client, email.upper()).status_code == 202
    old, latest = [message[3].split('#token=')[1] for message in sent]
    assert finish_registration(client, old).status_code == 400
    with client.application.app_context():
        RegistrationEmail.query.one().expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
        db.session.commit()
    assert finish_registration(client, latest).status_code == 400
    assert request_registration(client, email).status_code == 202
    assert request_registration(client, email).status_code == 429
    assert len(sent) == 3


def test_registration_validates_email_format_and_moderates_local_part(registration_client):
    client, sent = registration_client
    for invalid in ('aluno@', 'aluno@exemplo', 'ana..maria@example.com', 'aluno@-example.com'):
        assert request_registration(client, invalid).status_code == 422
    for offensive in ('MEU.PAU123@example.com', 'meupau123@example.com'):
        response = request_registration(client, offensive)
        assert response.status_code == 422
        assert response.json['detail'] == 'Use um e-mail sem termos ofensivos antes do @.'
    assert not sent
    assert request_registration(client, 'pau.gasol@meupau.example').status_code == 202
    assert len(sent) == 1


def test_registration_unavailable_without_mail_service(client):
    assert request_registration(client, 'aluno@example.com').status_code == 503
    assert finish_registration(client, None).status_code == 400


def test_registration_provider_failure_does_not_leave_a_token(registration_client, monkeypatch):
    from importlib import import_module
    from learnplay.app import RegistrationEmail

    client, _ = registration_client
    def fail_delivery(*_args):
        raise OSError('provider unavailable')

    monkeypatch.setattr(import_module('learnplay.app'), 'send_registration_email', fail_delivery)
    assert request_registration(client, 'aluno@example.com').status_code == 202
    with client.application.app_context():
        assert RegistrationEmail.query.count() == 0


def test_failed_registration_resend_preserves_delivered_link(registration_client, monkeypatch):
    from importlib import import_module

    client, sent = registration_client
    email = 'aluno@example.com'
    assert request_registration(client, email).status_code == 202
    previous = sent[0][3].split('#token=')[1]

    def fail_delivery(*_args):
        raise OSError('provider unavailable')

    monkeypatch.setattr(import_module('learnplay.app'), 'send_registration_email', fail_delivery)
    assert request_registration(client, email).status_code == 202
    assert finish_registration(client, previous).status_code == 201

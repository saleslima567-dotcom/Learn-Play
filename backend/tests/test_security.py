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
    assert client.post('/api/v1/auth/register', json={'name':{},'email':'test@example.com','password':'long-test-password'}, headers=headers).status_code == 422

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


def make_reset_account(client, email):
    response = client.post('/api/v1/auth/register', headers={'X-CSRF-Token': csrf(client)}, json={
        'name': 'Conta de recuperação', 'email': email, 'password': 'Original-segura-123!',
    })
    assert response.status_code == 201


def test_password_recovery_updates_login_and_revokes_sessions(reset_client):
    from learnplay.app import PasswordReset

    client, sent = reset_client
    email = 'aluno-recuperacao@example.com'
    make_reset_account(client, email)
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

    rejected = reset_post(sender, 'confirm', {'token': token, 'password': 'Meu-PÁU123456789!'})
    assert rejected.status_code == 422
    assert rejected.json['detail'] == 'Escolha uma senha sem termos ofensivos.'
    assert 'Meu-PÁU123456789!' not in rejected.get_data(as_text=True)

    too_short = reset_post(sender, 'confirm', {'token': token, 'password': 'x' * 14})
    assert too_short.status_code == 422 and '15' in too_short.json['detail']
    assert reset_post(sender, 'confirm', {'token': token, 'password': 'Nova-segura-123456!'}).status_code == 204
    assert client.get('/api/v1/me').status_code == 401
    assert reset_post(sender, 'confirm', {'token': token, 'password': 'Outra-segura-123456!'}).status_code == 400
    for password, status in [('Original-segura-123!', 401), ('Nova-segura-123456!', 200)]:
        response = sender.post('/api/v1/auth/login', headers={'X-CSRF-Token': csrf(sender)},
                               json={'email': email, 'password': password})
        assert response.status_code == status


def test_password_recovery_expiration_and_legacy_accounts(reset_client):
    from learnplay.app import PasswordReset

    client, sent = reset_client
    email = 'expira@example.com'
    make_reset_account(client, email)
    assert reset_post(client, 'request', {'email': 'admin@learnplay.local'}).status_code == 202
    assert not sent
    assert reset_post(client, 'request', {'email': email}).status_code == 202
    token = sent[0][3].split('#token=')[1]
    with client.application.app_context():
        PasswordReset.query.one().expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
        db.session.commit()
    assert reset_post(client, 'confirm', {'token': token, 'password': 'Nova-segura-123456!'}).status_code == 400
    assert client.post('/api/v1/auth/password-reset/confirm', json={
        'token': token, 'password': 'Nova-segura-123456!',
    }).status_code == 403


def test_password_recovery_stays_disabled_without_email_provider(client):
    assert client.get('/api/v1/auth/password-reset/availability').json == {'enabled': False}
    assert reset_post(client, 'request', {'email': 'nao-existe@example.com'}).status_code == 503


def test_password_reset_retries_a_transient_delivery_failure(reset_client, monkeypatch):
    from importlib import import_module
    from learnplay.app import PasswordReset, PasswordResetDelivery, drain_reset_email

    client, sent = reset_client
    email = 'aluno-reenvio@example.com'
    make_reset_account(client, email)

    def transport(*args):
        sent.append(args)
        if len(sent) == 1:
            raise TimeoutError('transport unavailable')

    monkeypatch.setattr(import_module('learnplay.app'), 'send_reset_email', transport)
    response = reset_post(client, 'request', {'email': email})
    assert response.status_code == 202
    assert len(sent) == 1
    with client.application.app_context():
        delivery = PasswordResetDelivery.query.one()
        assert delivery.attempts == 1 and PasswordReset.query.count() == 1
        delivery.next_attempt_at = datetime.now(timezone.utc) - timedelta(seconds=1)
        db.session.commit()

    drain_reset_email(client.application)
    assert len(sent) == 2 and sent[0][3] == sent[1][3]
    with client.application.app_context():
        assert PasswordResetDelivery.query.count() == 0 and PasswordReset.query.count() == 1
    token = sent[1][3].split('#token=')[1]
    assert reset_post(client, 'confirm', {'token': token, 'password': 'Nova-segura-123456!'}).status_code == 204


def test_new_password_requires_fifteen_characters_while_legacy_login_works(client):
    payload = {'name': 'José Pinto', 'email': 'josetest@example.test', 'password': 'x' * 14}
    headers = {'X-CSRF-Token': csrf(client)}
    rejected = client.post('/api/v1/auth/register', json=payload, headers=headers)
    assert rejected.status_code == 422 and '15' in rejected.json['detail']

    # A non-BMP character counts as one character in Python and in the form.
    payload['password'] = 'á' * 14 + '🙂'
    registered = client.post('/api/v1/auth/register', json=payload, headers=headers)
    assert registered.status_code == 201 and registered.json['user']['name'] == 'José Pinto'

    legacy = client.application.test_client()
    response = legacy.post('/api/v1/auth/login', headers={'X-CSRF-Token': csrf(legacy)}, json={
        'email': 'aluna@learnplay.local', 'password': 'Aluno12345!',
    })
    assert response.status_code == 200


def test_registration_moderates_names_in_multiple_languages(client):
    for name in ['Ana m\u200berda', 'Ana FUCK', 'Ana pendejo', 'Ana connard',
                 'Ana блядь', 'Ana شَرْمُوطَة', 'Ana 傻逼']:
        response = client.post('/api/v1/auth/register', headers={'X-CSRF-Token': csrf(client)}, json={
            'name': name, 'email': 'novo@example.test', 'password': 'Frase de exemplo segura.',
        })
        assert response.status_code == 422 and 'ofensivos' in response.json['detail']
    response = client.post('/api/v1/auth/register', headers={'X-CSRF-Token': csrf(client)}, json={
        'name': 'João D’Ávila', 'email': 'novo@example.test', 'password': 'Frase de exemplo segura.',
    })
    assert response.status_code == 201 and response.json['user']['name'] == 'João D’Ávila'


@pytest.mark.parametrize(('field', 'value', 'message'), [
    ('email', 'MEU.PAU123@example.com', 'Use um e-mail sem termos ofensivos antes do @.'),
    ('email', 'meupau123@example.com', 'Use um e-mail sem termos ofensivos antes do @.'),
    ('password', 'Meu-PÁU123456789!', 'Escolha uma senha sem termos ofensivos.'),
    ('password', 'Merda123456789012!', 'Escolha uma senha sem termos ofensivos.'),
    ('password', 'Exemplo connard 123!', 'Escolha uma senha sem termos ofensivos.'),
])
def test_registration_rejects_offensive_new_credentials(client, field, value, message):
    payload = {'name': 'João Pinto', 'email': 'joao.pinto@example.test', 'password': 'Pista Segura 283!'}
    headers = {'X-CSRF-Token': csrf(client)}
    rejected = client.post('/api/v1/auth/register', json={**payload, field: value}, headers=headers)
    assert rejected.status_code == 422
    assert rejected.json['detail'] == message
    assert value not in rejected.get_data(as_text=True)
    with client.application.app_context():
        assert User.query.filter_by(name=payload['name']).count() == 0
    assert client.post('/api/v1/auth/register', json=payload, headers=headers).status_code == 201


def test_moderation_keeps_existing_login_and_ignores_email_domain(client):
    email = 'meu.pau@example.test'
    password = 'Meu-Páu123456!'
    with client.application.app_context():
        db.session.add(User(name='Aluno antigo', email=email, password_hash=generate_password_hash(password)))
        db.session.commit()
    response = client.post('/api/v1/auth/login', json={'email': email, 'password': password},
                           headers={'X-CSRF-Token': csrf(client)})
    assert response.status_code == 200
    response = client.post('/api/v1/auth/register', headers={'X-CSRF-Token': csrf(client)}, json={
        'name': 'Pau Gasol', 'email': 'pau.gasol@meupau.example', 'password': 'Pista segura 456!',
    })
    assert response.status_code == 201

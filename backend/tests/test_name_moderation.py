import pytest

from learnplay.app import create_app, db
from learnplay.name_moderation import has_offensive_name


@pytest.mark.parametrize('name', ['meu pau', 'Meu Pau', 'MEU-PÁU', 'Meu\u200b Pau', 'Ana, meu pau'])
def test_portuguese_offensive_phrase_matches_case_and_punctuation(name):
    assert has_offensive_name(name)


@pytest.mark.parametrize('name', ['Paulo Kauã Sales Lima', 'Pau Gasol', 'Paulette Lima', 'José Pinto'])
def test_moderation_accepts_legitimate_names(name):
    assert not has_offensive_name(name)


def test_registration_rejects_offensive_name_before_creating_account(registration_token):
    app = create_app({'TESTING': True, 'SQLALCHEMY_DATABASE_URI': 'sqlite:///:memory:'})
    with app.app_context():
        db.create_all()
    client = app.test_client()
    headers = {'X-CSRF-Token': client.get('/api/v1/auth/csrf').json['csrf_token']}
    payload = {'token': registration_token(client, 'moderacao@example.test'), 'name': 'meu pau', 'password': 'Uma senha fictícia 123'}
    response = client.post('/api/v1/auth/register', json=payload, headers=headers)
    assert response.status_code == 422
    assert response.json['detail'] == 'Escolha um nome sem termos ofensivos.'
    payload['name'] = 'Pau Gasol'
    response = client.post('/api/v1/auth/register', json=payload, headers=headers)
    assert response.status_code == 201

# Python / backend/learnplay/app.py / Python 3.12 + Flask / LearnPlay REST API
from __future__ import annotations

from base64 import urlsafe_b64decode, urlsafe_b64encode
import hashlib
import hmac
import ipaddress
import json
import re
import time
import unicodedata
from html import escape as html_escape
import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from functools import wraps
from urllib.error import HTTPError
from urllib.parse import urlsplit

from flask import Flask, current_app, g, jsonify, make_response, render_template, request, send_file, send_from_directory, url_for
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import UniqueConstraint, and_, case, delete, event, func, or_, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import selectinload
from werkzeug.exceptions import BadRequest, RequestEntityTooLarge
from werkzeug.security import check_password_hash, generate_password_hash


from .demo_payments import METHODS, payment_qr, payment_receipt
from .name_moderation import has_offensive_email, has_offensive_name, has_offensive_password
from .reset_mail import reset_mail_enabled, send_reset_email


db = SQLAlchemy()
MIN_NEW_PASSWORD_LENGTH = 15
MAX_PASSWORD_LENGTH = 128
NEW_PASSWORD_MESSAGE = f'Use de {MIN_NEW_PASSWORD_LENGTH} a {MAX_PASSWORD_LENGTH} caracteres.'


def has_new_password_length(password):
    return (isinstance(password, str) and MIN_NEW_PASSWORD_LENGTH <= len(password) <= MAX_PASSWORD_LENGTH
            and not any(unicodedata.category(char) == 'Cs' for char in password))


def now_utc():
    return datetime.now(timezone.utc)


def token_hash(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


class User(db.Model):
    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    name = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(254), unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String(256), nullable=False)
    role = db.Column(db.String(20), nullable=False, default='student')
    status = db.Column(db.String(20), nullable=False, default='active')
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=now_utc)

    def public(self):
        return {'id': self.id, 'name': self.name, 'email': self.email, 'role': self.role, 'status': self.status}


class ServerSession(db.Model):
    id = db.Column(db.String(64), primary_key=True)  # SHA-256 digest; raw cookie is never stored.
    user_id = db.Column(db.String(36), db.ForeignKey('user.id'), nullable=True)
    csrf_hash = db.Column(db.String(64), nullable=False)
    expires_at = db.Column(db.DateTime(timezone=True), nullable=False)
    revoked_at = db.Column(db.DateTime(timezone=True), nullable=True)


class PasswordReset(db.Model):
    token_digest = db.Column(db.String(64), primary_key=True)
    user_id = db.Column(db.String(36), db.ForeignKey('user.id', ondelete='CASCADE'), nullable=False, index=True)
    expires_at = db.Column(db.DateTime(timezone=True), nullable=False, index=True)


class PasswordResetDelivery(db.Model):
    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = db.Column(db.String(36), db.ForeignKey('user.id', ondelete='CASCADE'), nullable=False, index=True)
    expires_at = db.Column(db.DateTime(timezone=True), nullable=False)
    next_attempt_at = db.Column(db.DateTime(timezone=True), nullable=False, index=True)
    attempts = db.Column(db.Integer, nullable=False, default=0)


RESET_TTL_MINUTES = 30
RESET_TOKEN = re.compile(r'[A-Za-z0-9_-]{43}')


class RateLimitBucket(db.Model):
    key = db.Column(db.String(64), primary_key=True)
    window = db.Column(db.BigInteger, primary_key=True)
    count = db.Column(db.Integer, nullable=False)


def purge_stale_sessions():
    cutoff = now_utc() - timedelta(days=7)
    result = db.session.execute(ServerSession.__table__.delete().where(
        (ServerSession.expires_at < cutoff) | (ServerSession.revoked_at < cutoff),
    ))
    db.session.commit()
    return result.rowcount


def take_rate_limit(scope, subject, limit, seconds=600):
    # Shared, atomic counters across Gunicorn workers; no extra service required.
    window = int(time.time()) // seconds * seconds
    key = token_hash(scope + ':' + subject)
    table = RateLimitBucket.__table__
    with db.engine.begin() as conn:
        insert = pg_insert if conn.dialect.name == 'postgresql' else sqlite_insert
        stmt = insert(table).values(key=key, window=window, count=1)
        stmt = stmt.on_conflict_do_update(index_elements=[table.c.key, table.c.window],
            set_={'count': table.c.count + 1},
            where=table.c.count < limit).returning(table.c.count)
        allowed = conn.execute(stmt).scalar_one_or_none() is not None
        # Expired buckets need not be retained; amortize cleanup.
        if secrets.randbelow(100) == 0:
            conn.execute(table.delete().where(table.c.window < int(time.time()) - 86400))
    return allowed


def client_address(app):
    # Trust forwarded addresses only when an operator explicitly configures
    # the number of trusted ingress hops. Do not trust caller-supplied prefixes.
    address = request.remote_addr or 'unknown'
    hops = app.config['TRUST_PROXY_HOPS']
    if hops:
        chain = request.headers.get('X-Forwarded-For', '').split(',')
        if len(chain) >= hops:
            address = chain[-hops].strip()
    try:
        return str(ipaddress.ip_address(address))
    except ValueError:
        return 'unknown'


DEMO_INSTRUCTOR_EMAIL = 'professor@learnplay.local'


# Public local demonstration credentials must never be accepted in production.
DEMO_ACCOUNTS = (
    ('aluna@learnplay.local', 'DEMO_STUDENT_PASSWORD', 'Aluno12345!'),
    (DEMO_INSTRUCTOR_EMAIL, 'DEMO_INSTRUCTOR_PASSWORD', 'Professor123!'),
    ('admin@learnplay.local', 'DEMO_ADMIN_PASSWORD', 'Admin123456!'),
)


def production_mode(app):
    return bool(app.config['SESSION_COOKIE_SECURE'] or os.getenv('RENDER') == 'true')


def demo_password(email):
    return next((default for address, _, default in DEMO_ACCOUNTS if address == email), None)


def revoke_insecure_demo_sessions():
    # Rotate only known insecure demo passwords using operator-configured secrets.
    if not production_mode(current_app):
        return
    defaults = {row[2] for row in DEMO_ACCOUNTS}
    configured = [os.getenv(key, '') for _, key, _ in DEMO_ACCOUNTS]
    for email, key, default in DEMO_ACCOUNTS:
        if '\x00' in email:
            return problem(401, 'E-mail ou senha inválidos')
        user = User.query.filter_by(email=email).first()
        if not user or not check_password_hash(user.password_hash, default):
            continue
        new_password = os.getenv(key, '')
        if 16 <= len(new_password) <= 128 and new_password not in defaults and configured.count(new_password) == 1:
            user.password_hash = generate_password_hash(new_password, method='scrypt')
            current_app.logger.info('Rotated insecure demo credential for role=%s', user.role)
        else:
            current_app.logger.warning('Insecure demo credential blocked for role=%s; configure a unique strong secret in %s and redeploy.', user.role, key)
        ServerSession.query.filter_by(user_id=user.id, revoked_at=None).update({'revoked_at': now_utc()})
    db.session.commit()


# Public names in the demo catalog are separate from the account that manages the courses.
DEMO_COURSE_INSTRUCTORS = {
    ('Programação', 'Python do zero ao primeiro projeto'): 'Marina Azevedo',
    ('Design', 'Design de interfaces digitais'): 'Elisa Moura',
    ('Tecnologia', 'Git e GitHub para equipes'): 'Bruno Almeida',
    ('Negócios', 'Comunicação e liderança'): 'Camila Nogueira',
}


CATALOG_GOALS = {
    'Programação': 'Aprender a programar',
    'Design': 'Desenhar interfaces',
    'Tecnologia': 'Usar ferramentas de tecnologia',
    'Negócios': 'Desenvolver habilidades de negócio',
}
CATALOG_ACCENTS = 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑáàâãäéèêëíìîïóòôõöúùûüçñ'
CATALOG_PLAIN = 'AAAAAEEEEIIIIOOOOOUUUUCNaaaaaeeeeiiiiooooouuuucn'


def catalog_fold(value):
    return ''.join(char for char in unicodedata.normalize('NFD', value.lower())
                   if not unicodedata.combining(char))


def encode_course_cursor(course):
    return urlsafe_b64encode(json.dumps([course.title, course.id]).encode()).decode()


def decode_course_cursor(cursor):
    try:
        if len(cursor) > 1400:
            raise ValueError
        title, course_id = json.loads(urlsafe_b64decode(cursor))
        if not isinstance(title, str) or len(title) > 140 or '\x00' in title or str(uuid.UUID(course_id)) != course_id:
            raise ValueError
        return title, course_id
    except (TypeError, ValueError, AttributeError):
        raise InvalidField('Marcador de página inválido') from None


class Course(db.Model):
    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    instructor_id = db.Column(db.String(36), db.ForeignKey('user.id'), nullable=False)
    title = db.Column(db.String(140), nullable=False)
    description = db.Column(db.Text, nullable=False)
    category = db.Column(db.String(60), nullable=False, default='Geral')
    level = db.Column(db.String(30), nullable=False, default='Iniciante')
    price = db.Column(db.Numeric(10, 2), nullable=False, default=Decimal('0.00'))
    status = db.Column(db.String(20), nullable=False, default='published')
    cover_color = db.Column(db.String(20), nullable=False, default='violet')
    instructor = db.relationship('User', foreign_keys=[instructor_id])

    def public(self, details=False, include_titles=False, lessons=None):
        if lessons is None:
            lessons = Lesson.query.join(Section).filter(Section.course_id == self.id, Lesson.status == 'published').order_by(Section.position, Lesson.position).all()
        demo_name = None
        if self.instructor.email == DEMO_INSTRUCTOR_EMAIL:
            demo_name = DEMO_COURSE_INSTRUCTORS.get((self.category, self.title))
        data = {'id': self.id, 'title': self.title, 'description': self.description, 'category': self.category,
                'level': self.level, 'price': float(self.price), 'status': self.status,
                'cover_color': self.cover_color, 'instructor': demo_name or self.instructor.name,
                'instructor_is_demo': demo_name is not None,
                'lesson_count': len(lessons), 'duration_minutes': sum(x.duration_seconds for x in lessons) // 60}
        if include_titles:
            data['lesson_titles'] = [lesson.title for lesson in lessons]
        if details:
            data['lessons'] = [x.public() for x in lessons]
            assessment = Assessment.query.filter_by(course_id=self.id).first()
            current = (latest_assessment_revision(assessment.id) or assessment) if assessment else None
            data['assessment'] = current.public() if current else None
        return data


class Section(db.Model):
    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    course_id = db.Column(db.String(36), db.ForeignKey('course.id', ondelete='CASCADE'), nullable=False)
    title = db.Column(db.String(140), nullable=False)
    position = db.Column(db.Integer, nullable=False)


class Lesson(db.Model):
    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    section_id = db.Column(db.String(36), db.ForeignKey('section.id', ondelete='CASCADE'), nullable=False)
    title = db.Column(db.String(140), nullable=False)
    description = db.Column(db.Text, nullable=False, default='')
    duration_seconds = db.Column(db.Integer, nullable=False, default=600)
    position = db.Column(db.Integer, nullable=False)
    status = db.Column(db.String(20), nullable=False, default='published')
    media_key = db.Column(db.String(255), nullable=True)

    def public(self):
        return {'id': self.id, 'title': self.title, 'description': self.description, 'duration_seconds': self.duration_seconds, 'position': self.position}


class Enrollment(db.Model):
    __table_args__ = (UniqueConstraint('student_id', 'course_id', name='uq_enrollment_student_course'),)
    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    student_id = db.Column(db.String(36), db.ForeignKey('user.id'), nullable=False)
    course_id = db.Column(db.String(36), db.ForeignKey('course.id'), nullable=False)
    status = db.Column(db.String(30), nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=now_utc)
    activated_at = db.Column(db.DateTime(timezone=True), nullable=True)
    course = db.relationship('Course')

    def public(self):
        return {'id': self.id, 'course_id': self.course_id, 'course': self.course.public(), 'status': self.status,
                'created_at': self.created_at.isoformat(), 'progress_percent': progress_for(self.student_id, self.course_id)}


class IssuedCertificate(db.Model):
    enrollment_id = db.Column(db.String(36), db.ForeignKey('enrollment.id', ondelete='CASCADE'), primary_key=True)
    holder_name = db.Column(db.String(100), nullable=False)
    course_title = db.Column(db.String(140), nullable=False)
    issued_at = db.Column(db.DateTime(timezone=True), nullable=False, default=now_utc)


class SharedCertificate(db.Model):
    enrollment_id = db.Column(db.String(36), db.ForeignKey('enrollment.id', ondelete='CASCADE'), primary_key=True)
    token = db.Column(db.String(32), unique=True, nullable=False)
    holder_name = db.Column(db.String(100), nullable=False)
    course_title = db.Column(db.String(140), nullable=False)
    issued_at = db.Column(db.DateTime(timezone=True), nullable=False, default=now_utc)

    def verification_url(self):
        return url_for('verify_shared_certificate', token=self.token)


class ProjectAchievement(db.Model):
    student_id = db.Column(db.String(36), db.ForeignKey('user.id', ondelete='CASCADE'), primary_key=True)
    course_id = db.Column(db.String(36), db.ForeignKey('course.id', ondelete='CASCADE'), primary_key=True)
    url = db.Column(db.String(2048), nullable=False)


class Favorite(db.Model):
    __table_args__ = (UniqueConstraint('student_id', 'course_id', name='uq_favorite_student_course'),)
    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    student_id = db.Column(db.String(36), db.ForeignKey('user.id'), nullable=False, index=True)
    course_id = db.Column(db.String(36), db.ForeignKey('course.id'), nullable=False, index=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=now_utc)
    course = db.relationship('Course')


class CourseResume(db.Model):
    __table_args__ = (UniqueConstraint('student_id', 'course_id', name='uq_resume_student_course'),)
    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    student_id = db.Column(db.String(36), db.ForeignKey('user.id'), nullable=False, index=True)
    course_id = db.Column(db.String(36), db.ForeignKey('course.id'), nullable=False, index=True)
    lesson_id = db.Column(db.String(36), db.ForeignKey('lesson.id'), nullable=False)
    updated_at = db.Column(db.DateTime(timezone=True), nullable=False, default=now_utc, onupdate=now_utc)


class LessonCompletion(db.Model):
    __table_args__ = (UniqueConstraint('student_id', 'lesson_id', name='uq_completion_student_lesson'),)
    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    student_id = db.Column(db.String(36), db.ForeignKey('user.id'), nullable=False)
    lesson_id = db.Column(db.String(36), db.ForeignKey('lesson.id'), nullable=False)
    completed_at = db.Column(db.DateTime(timezone=True), nullable=False, default=now_utc)


class Assessment(db.Model):
    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    course_id = db.Column(db.String(36), db.ForeignKey('course.id'), nullable=False, unique=True)
    title = db.Column(db.String(140), nullable=False)
    passing_score = db.Column(db.Integer, nullable=False, default=70)
    max_attempts = db.Column(db.Integer, nullable=False, default=3)

    def public(self):
        qs = AssessmentQuestion.query.filter_by(assessment_id=self.id).order_by(AssessmentQuestion.position).all()
        return {'id': self.id, 'title': self.title, 'passing_score': self.passing_score, 'max_attempts': self.max_attempts,
                'questions': [{'id': q.id, 'prompt': q.prompt, 'options': q.options} for q in qs]}


class AssessmentQuestion(db.Model):
    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    assessment_id = db.Column(db.String(36), db.ForeignKey('assessment.id', ondelete='CASCADE'), nullable=False)
    prompt = db.Column(db.String(400), nullable=False)
    options = db.Column(db.JSON, nullable=False)
    correct_option = db.Column(db.Integer, nullable=False)
    position = db.Column(db.Integer, nullable=False)


class AssessmentAttempt(db.Model):
    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    assessment_id = db.Column(db.String(36), db.ForeignKey('assessment.id'), nullable=False)
    student_id = db.Column(db.String(36), db.ForeignKey('user.id'), nullable=False)
    attempt_number = db.Column(db.Integer, nullable=False)
    score = db.Column(db.Integer, nullable=False)
    submitted_at = db.Column(db.DateTime(timezone=True), nullable=False, default=now_utc)


class AssessmentRevision(db.Model):
    __table_args__ = (UniqueConstraint('assessment_id', 'version', name='uq_assessment_revision_version'),)
    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    assessment_id = db.Column(db.String(36), db.ForeignKey('assessment.id', ondelete='CASCADE'), nullable=False)
    version = db.Column(db.Integer, nullable=False)
    title = db.Column(db.String(140), nullable=False)
    passing_score = db.Column(db.Integer, nullable=False)
    max_attempts = db.Column(db.Integer, nullable=False)
    questions = db.Column(db.JSON, nullable=False)

    def public(self):
        return {'id': self.id, 'title': self.title, 'passing_score': self.passing_score,
                'max_attempts': self.max_attempts, 'questions': [
                    {key: row[key] for key in ('id', 'prompt', 'options')} for row in self.questions
                ]}


class AssessmentRevisionAttempt(db.Model):
    __table_args__ = (
        UniqueConstraint('revision_id', 'student_id', 'attempt_number', name='uq_assessment_revision_attempt'),
    )
    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    revision_id = db.Column(db.String(36), db.ForeignKey('assessment_revision.id', ondelete='CASCADE'), nullable=False)
    student_id = db.Column(db.String(36), db.ForeignKey('user.id', ondelete='CASCADE'), nullable=False)
    attempt_number = db.Column(db.Integer, nullable=False)
    score = db.Column(db.Integer, nullable=False)
    submitted_at = db.Column(db.DateTime(timezone=True), nullable=False, default=now_utc)


def latest_assessment_revision(assessment_id):
    return (AssessmentRevision.query.filter_by(assessment_id=assessment_id)
            .order_by(AssessmentRevision.version.desc()).first())


class DemoPayment(db.Model):
    enrollment_id = db.Column(db.String(36), db.ForeignKey('enrollment.id', ondelete='CASCADE'), primary_key=True)
    reference = db.Column(db.String(36), nullable=False, unique=True)
    amount = db.Column(db.Numeric(10, 2), nullable=False)
    course_title = db.Column(db.String(140), nullable=False)
    method = db.Column(db.String(12), nullable=False)
    approved_at = db.Column(db.DateTime(timezone=True), nullable=True)


class PaymentEvent(db.Model):
    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    provider_event_id = db.Column(db.String(160), nullable=False, unique=True)
    enrollment_id = db.Column(db.String(36), db.ForeignKey('enrollment.id'), nullable=False)
    payload_digest = db.Column(db.String(64), nullable=False)
    status = db.Column(db.String(20), nullable=False, default='received')
    received_at = db.Column(db.DateTime(timezone=True), nullable=False, default=now_utc)

class NotificationOutbox(db.Model):
    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    event_key = db.Column(db.String(180), unique=True, nullable=False)
    recipient_id = db.Column(db.String(36), db.ForeignKey('user.id'), nullable=False)
    event_type = db.Column(db.String(60), nullable=False)
    payload = db.Column(db.JSON, nullable=False)
    status = db.Column(db.String(20), nullable=False, default='pending')
    attempts = db.Column(db.Integer, nullable=False, default=0)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=now_utc)


def progress_for(student_id, course_id):
    total = db.session.query(func.count(Lesson.id)).join(Section).filter(Section.course_id == course_id, Lesson.status == 'published').scalar() or 0
    if not total:
        return 0
    done = db.session.query(func.count(LessonCompletion.id)).join(Lesson).join(Section).filter(
        LessonCompletion.student_id == student_id, Section.course_id == course_id, Lesson.status == 'published').scalar() or 0
    return 100 if done == total else min(99, round(done * 100 / total))


def course_lessons_completed(student_id, course_id):
    published = Lesson.query.join(Section).filter(Section.course_id == course_id, Lesson.status == 'published')
    completed_ids = db.session.query(LessonCompletion.lesson_id).filter_by(student_id=student_id)
    return published.first() is not None and published.filter(~Lesson.id.in_(completed_ids)).first() is None


class InvalidField(ValueError):
    pass


def validated_text(value, label, minimum, maximum):
    if not isinstance(value, str) or not minimum <= len(value.strip()) <= maximum:
        raise InvalidField(f'{label}: informe de {minimum} a {maximum} caracteres')
    clean = value.strip()
    if '\x00' in clean:
        raise InvalidField(f'{label}: texto inválido')
    return clean


def validated_integer(value, label, minimum, maximum):
    if type(value) is not int and not (isinstance(value, str) and value.strip().isascii()
                                       and value.strip().isdecimal() and len(value.strip()) <= 10):
        raise InvalidField(f'{label}: informe um número inteiro')
    number = int(value)
    if not minimum <= number <= maximum:
        raise InvalidField(f'{label}: informe um valor de {minimum} a {maximum}')
    return number


def validated_price(value):
    try:
        price = Decimal(str(value)).quantize(Decimal('0.01'))
        if price.is_finite() and Decimal('0') <= price <= Decimal('99999999.99'):
            return price
    except ArithmeticError:
        pass
    raise InvalidField('Informe um preço válido em reais')


def insert_for_database(model):
    insert = pg_insert if db.engine.dialect.name == 'postgresql' else sqlite_insert
    return insert(model)


def deliver_reset_email(app, delivery_id):
    with app.app_context():
        now = now_utc()
        delivery = db.session.get(PasswordResetDelivery, delivery_id)
        if not delivery:
            return
        user = db.session.get(User, delivery.user_id, with_for_update={'read': True, 'key_share': True})
        if not user or user.status != 'active':
            db.session.delete(delivery)
            db.session.commit()
            return
        claimed = db.session.execute(
            update(PasswordResetDelivery).where(
                PasswordResetDelivery.id == delivery_id,
                PasswordResetDelivery.next_attempt_at <= now,
                PasswordResetDelivery.expires_at > now,
                PasswordResetDelivery.attempts < 3,
            ).values(attempts=PasswordResetDelivery.attempts + 1, next_attempt_at=now + timedelta(minutes=1))
            .returning(PasswordResetDelivery.attempts, PasswordResetDelivery.expires_at)
            .execution_options(synchronize_session=False)
        ).one_or_none()
        if not claimed:
            return

        attempts, expiry = claimed
        key = app.config['BREVO_API_KEY']
        # The random delivery ID and a purpose-specific secret reproduce the same link
        # on retry. The database stores only its digest, never the raw token.
        secret = hmac.digest(key.encode(), b'learnplay:password-reset:delivery-key:v1', 'sha256')
        raw = urlsafe_b64encode(hmac.digest(secret, delivery_id.encode(), 'sha256')).decode().rstrip('=')
        digest = token_hash(raw)
        reset = insert_for_database(PasswordReset).values(
            token_digest=digest, user_id=user.id, expires_at=expiry,
        ).on_conflict_do_nothing(index_elements=['token_digest'])
        db.session.execute(reset)
        recipient = user.email
        db.session.commit()

        expires_at = expiry if expiry.tzinfo else expiry.replace(tzinfo=timezone.utc)
        minutes = max(1, (int((expires_at - now).total_seconds()) + 59) // 60)
        link = f"{app.config['PUBLIC_APP_ORIGIN']}/redefinir-senha#token={raw}"
        retry = False
        try:
            send_reset_email(key, app.config['PASSWORD_RESET_FROM_EMAIL'], recipient, link, minutes)
        except (OSError, ValueError) as error:
            if isinstance(error, HTTPError):
                retry = error.code in (408, 429) or 500 <= error.code < 600
            else:
                retry = isinstance(error, OSError)
            app.logger.warning('Falha no envio da recuperação de senha (tentativa %d, falha temporária: %s)',
                               attempts, retry)
        if not retry or attempts == 3:
            db.session.execute(delete(PasswordResetDelivery.__table__).where(PasswordResetDelivery.id == delivery_id))
            db.session.commit()


def drain_reset_email(app):
    with app.app_context():
        now = now_utc()
        db.session.execute(delete(PasswordReset.__table__).where(PasswordReset.expires_at <= now))
        db.session.execute(delete(PasswordResetDelivery.__table__).where(PasswordResetDelivery.expires_at <= now))
        pending = (PasswordResetDelivery.query.filter(
            PasswordResetDelivery.next_attempt_at <= now, PasswordResetDelivery.attempts < 3,
        ).order_by(PasswordResetDelivery.next_attempt_at).limit(5).all())
        delivery_ids = [delivery.id for delivery in pending]
        db.session.commit()
    for delivery_id in delivery_ids:
        deliver_reset_email(app, delivery_id)


def create_app(test_config=None):
    app = Flask(__name__, static_folder='static/assets', static_url_path='/assets')
    database_url = os.getenv('DATABASE_URL', 'sqlite:///learnplay.db')
    if database_url.startswith('postgres://'):
        database_url = 'postgresql+psycopg://' + database_url[len('postgres://'):]
    elif database_url.startswith('postgresql://'):
        database_url = 'postgresql+psycopg://' + database_url[len('postgresql://'):]
    app.config.update(
        SQLALCHEMY_DATABASE_URI=database_url,
        SQLALCHEMY_TRACK_MODIFICATIONS=False,
        SESSION_COOKIE_NAME='learnplay_session',
        SESSION_COOKIE_SECURE=os.getenv('COOKIE_SECURE', 'false').lower() == 'true',
        SESSION_TTL_HOURS=12,
        BREVO_API_KEY=os.getenv('BREVO_API_KEY', '').strip(),
        PASSWORD_RESET_FROM_EMAIL=os.getenv('PASSWORD_RESET_FROM_EMAIL', '').strip(),
        PUBLIC_APP_ORIGIN=os.getenv('PUBLIC_APP_ORIGIN', '').strip().rstrip('/'),
        MAX_CONTENT_LENGTH=128 * 1024,
        TRUST_PROXY_HOPS=int(os.getenv('TRUST_PROXY_HOPS', '0')),
        RATE_LIMITS_ENABLED=True,
    )
    if test_config:
        app.config.update(test_config)
    os.makedirs(app.instance_path, exist_ok=True)
    db.init_app(app)
    with app.app_context():
        if db.engine.dialect.name == 'sqlite':
            @event.listens_for(db.engine, 'connect')
            def register_catalog_fold(connection, _record):
                connection.create_function('catalog_fold', 1, catalog_fold, deterministic=True)

    @app.errorhandler(OperationalError)
    def database_unavailable(error):
        app.logger.error('Banco de dados indisponível (%s)', type(error.orig).__name__)
        return problem(503, 'Banco de dados indisponível. Tente novamente.')

    @app.errorhandler(RequestEntityTooLarge)
    def too_large(_error):
        return problem(413, 'Requisição muito grande')

    @app.errorhandler(InvalidField)
    def invalid_field(error):
        return problem(422, str(error))

    @app.errorhandler(BadRequest)
    def malformed(_error):
        return problem(400, 'Requisição inválida')

    @app.before_request
    def protect_requests():
        if not request.path.startswith('/api/v1/'):
            return
        if request.content_length is not None and request.content_length > app.config['MAX_CONTENT_LENGTH']:
            return problem(413, 'Requisição muito grande')
        data = {}
        if request.method in ('POST', 'PUT', 'PATCH', 'DELETE') and request.is_json:
            data = request.get_json()
            if not isinstance(data, dict):
                return problem(422, 'O corpo JSON deve ser um objeto')
        if not app.config['RATE_LIMITS_ENABLED']:
            return
        path = request.path
        ip = client_address(app)
        buckets = []
        if path == '/api/v1/auth/csrf':
            buckets = [('csrf-ip', ip, 60)]
        elif path == '/api/v1/auth/register':
            buckets = [('register-ip', ip, 10)]
        elif path == '/api/v1/auth/login':
            email = data.get('email', '')
            email = email.strip().lower()[:254] if isinstance(email, str) else ''
            buckets = [('login-ip', ip, 30), ('login-account', email, 10)]
        elif path == '/api/v1/auth/password-reset/request':
            email = data.get('email', '')
            email = email.strip().lower()[:254] if isinstance(email, str) else ''
            buckets = [('reset-request-ip', ip, 15), ('reset-request-account', email, 3)]
        elif path == '/api/v1/auth/password-reset/confirm':
            buckets = [('reset-confirm-ip', ip, 15)]
        if any(not take_rate_limit(scope, subject, limit) for scope, subject, limit in buckets):
            response = jsonify(type='about:blank', title='Limite de solicitações', status=429, detail='Muitas solicitações. Tente novamente mais tarde.')
            response.status_code = 429
            response.headers['Retry-After'] = str(600 - int(time.time()) % 600)
            return response

    @app.before_request
    def load_session():
        if request.endpoint in {'live', 'ready'}:
            return
        raw = request.cookies.get(app.config['SESSION_COOKIE_NAME'])
        record = db.session.get(ServerSession, token_hash(raw)) if raw else None
        if record and record.revoked_at is None and (record.expires_at.replace(tzinfo=timezone.utc) if record.expires_at.tzinfo is None else record.expires_at) > now_utc():
            g.server_session = record
            g.user = db.session.get(User, record.user_id) if record.user_id else None
        else:
            g.server_session = None
            g.user = None
        if request.method in ('POST', 'PUT', 'PATCH', 'DELETE'):
            if not g.server_session or not secrets.compare_digest(token_hash(request.headers.get('X-CSRF-Token', '')), g.server_session.csrf_hash):
                return problem(403, 'Token CSRF ausente ou inválido')

    @app.after_request
    def set_security_headers(response):
        response.headers['X-Content-Type-Options'] = 'nosniff'
        certificate_verification = request.path.startswith('/certificados/verificar/')
        private_document = certificate_verification or request.path == '/redefinir-senha'
        response.headers['Referrer-Policy'] = 'no-referrer' if private_document else 'same-origin'
        if private_document:
            response.headers['X-Robots-Tag'] = 'noindex, nofollow'
        response.headers['X-Frame-Options'] = 'DENY'
        script_policy = "'self'"
        nonce = getattr(g, 'certificate_script_nonce', None)
        if nonce:
            script_policy += f" 'nonce-{nonce}'"
        response.headers['Content-Security-Policy'] = (
            f"frame-ancestors 'none'; object-src 'none'; base-uri 'self'; script-src {script_policy}"
        )
        response.headers['Cache-Control'] = 'no-store' if private_document or request.path.startswith('/api/v1/') else 'no-cache'
        if request.path.startswith('/api/v1/'):
            response.vary.add('Cookie')
        if production_mode(app):
            response.headers['Strict-Transport-Security'] = 'max-age=31536000'
        return response

    @app.get('/')
    @app.get('/redefinir-senha')
    def frontend_index():
        return send_from_directory(os.path.join(app.root_path, 'static'), 'index.html')

    def require_user(*roles):
        def decorator(fn):
            @wraps(fn)
            def wrapped(*args, **kwargs):
                if not g.user or g.user.status != 'active':
                    return problem(401, 'Autenticação necessária')
                if roles and g.user.role not in roles:
                    return problem(403, 'Perfil sem permissão para esta operação')
                return fn(*args, **kwargs)
            return wrapped
        return decorator

    def csrf_for_session(raw):
        # Bind the token to the session without invalidating it for other tabs.
        return hmac.new(raw.encode(), b'learnplay-csrf-v1', hashlib.sha256).hexdigest()

    def establish_session(user_id=None):
        if g.server_session:
            g.server_session.revoked_at = now_utc()
        raw = secrets.token_urlsafe(32)
        csrf = csrf_for_session(raw)
        record = ServerSession(id=token_hash(raw), user_id=user_id, csrf_hash=token_hash(csrf), expires_at=now_utc() + timedelta(hours=app.config['SESSION_TTL_HOURS']))
        db.session.add(record)
        return raw, csrf

    def session_cookie(response, raw, max_age=43200):
        response.set_cookie(app.config['SESSION_COOKIE_NAME'], raw, httponly=True, secure=app.config['SESSION_COOKIE_SECURE'],
                            samesite='Lax', max_age=max_age, path='/')
        return response

    @app.get('/api/v1/health/live')
    def live():
        return jsonify(status='ok')

    @app.get('/api/v1/health/ready')
    def ready():
        try:
            db.session.execute(db.text('SELECT 1'))
            return jsonify(status='ready', database='ok')
        except OperationalError:
            return problem(503, 'Banco de dados indisponível')

    @app.get('/api/v1/auth/csrf')
    def csrf():
        if g.server_session:
            raw = request.cookies.get(app.config['SESSION_COOKIE_NAME'])
            csrf_value = csrf_for_session(raw)
            digest = token_hash(csrf_value)
            if not secrets.compare_digest(digest, g.server_session.csrf_hash):
                g.server_session.csrf_hash = digest
                db.session.commit()
        else:
            raw, csrf_value = establish_session()
            db.session.commit()
            response = jsonify(csrf_token=csrf_value)
            return session_cookie(response, raw)
        return jsonify(csrf_token=csrf_value)

    @app.post('/api/v1/auth/register')
    def register():
        data = request.get_json(silent=True) or {}
        if not all(isinstance(data.get(field), str) for field in ('name', 'email', 'password')):
            return problem(422, 'Campos de cadastro inválidos')
        name, email, password = data['name'].strip(), data['email'].strip().lower(), data['password']
        if (not 2 <= len(name) <= 100 or not 3 <= len(email) <= 254 or email.count('@') != 1
                or not all(email.split('@')) or any(c.isspace() for c in email)
                or '\x00' in name or '\x00' in email):
            return problem(422, 'Informe um nome e um e-mail válido.')
        if not has_new_password_length(password):
            return problem(422, NEW_PASSWORD_MESSAGE)
        if any(unicodedata.category(char) == 'Cs' for char in name + email):
            return problem(422, 'Informe um nome, e-mail e senha válidos.')
        if has_offensive_name(name):
            return problem(422, 'Escolha um nome sem termos ofensivos.')
        if has_offensive_email(email):
            return problem(422, 'Use um e-mail sem termos ofensivos antes do @.')
        if has_offensive_password(password):
            return problem(422, 'Escolha uma senha sem termos ofensivos.')
        statement = insert_for_database(User).values(
            name=name, email=email, password_hash=generate_password_hash(password, method='scrypt'),
        )
        user_id = db.session.execute(statement.on_conflict_do_nothing(index_elements=['email'])
                                     .returning(User.id)).scalar()
        if user_id is None:
            return problem(409, 'Este e-mail já está cadastrado')
        raw, csrf_value = establish_session(user_id)
        db.session.commit()
        user = db.session.get(User, user_id)
        response = jsonify(user=user.public(), csrf_token=csrf_value)
        response.status_code = 201
        return session_cookie(response, raw)

    @app.post('/api/v1/auth/login')
    def login():
        data = request.get_json(silent=True) or {}
        email, password = data.get('email'), data.get('password')
        if not isinstance(email, str) or not isinstance(password, str) or not 1 <= len(email) <= 254 or not 1 <= len(password) <= MAX_PASSWORD_LENGTH:
            return problem(401, 'E-mail ou senha inválidos')
        email = email.strip().lower()
        if production_mode(app) and demo_password(email) == password:
            return problem(401, 'E-mail ou senha inválidos')
        user = User.query.filter_by(email=email).first()
        if not user or not check_password_hash(user.password_hash, password) or user.status != 'active':
            return problem(401, 'E-mail ou senha inválidos')
        verified_hash = user.password_hash
        if db.engine.dialect.name == 'sqlite':
            db.session.execute(update(User).where(User.id == user.id).values(status=User.status))
        user = User.query.filter_by(id=user.id).populate_existing().with_for_update().first()
        if not user or user.password_hash != verified_hash or user.status != 'active':
            return problem(401, 'E-mail ou senha inválidos')
        raw, csrf_value = establish_session(user.id)
        db.session.commit()
        response = jsonify(user=user.public(), csrf_token=csrf_value)
        return session_cookie(response, raw)

    @app.get('/api/v1/auth/password-reset/availability')
    def password_reset_availability():
        return jsonify(enabled=reset_mail_enabled(app.config))

    @app.post('/api/v1/auth/password-reset/request')
    def request_password_reset():
        if not reset_mail_enabled(app.config):
            return problem(503, 'A recuperação por e-mail ainda não está disponível.')
        body = request.get_json(silent=True) or {}
        email = body.get('email')
        if not isinstance(email, str):
            return problem(422, 'Informe o e-mail cadastrado.')
        email = email.strip().lower()
        if not 3 <= len(email) <= 254 or not re.fullmatch(r'[^@\s\x00]+@[^@\s\x00]+', email):
            return problem(422, 'Informe um e-mail válido.')
        response = make_response(jsonify(message=(
            'Se o e-mail estiver cadastrado e a conta puder ser recuperada, você receberá um link. '
            'Confira também o spam.'
        )), 202)

        @response.call_on_close
        def deliver_after_response():
            # Gunicorn closes the response after sending it. A provider timeout does
            # not change what the requester sees or reveal whether the account exists.
            with app.app_context():
                user = User.query.filter_by(email=email, status='active').first()
                if not user or demo_password(user.email):
                    return
                now = now_utc()
                delivery = PasswordResetDelivery(user_id=user.id, next_attempt_at=now,
                                                 expires_at=now + timedelta(minutes=RESET_TTL_MINUTES))
                db.session.add(delivery)
                db.session.flush()
                delivery_id = delivery.id
                db.session.commit()
            deliver_reset_email(app, delivery_id)

        return response

    @app.post('/api/v1/auth/password-reset/confirm')
    def confirm_password_reset():
        body = request.get_json(silent=True) or {}
        raw, password = body.get('token'), body.get('password')
        if not has_new_password_length(password):
            return problem(422, NEW_PASSWORD_MESSAGE)
        if has_offensive_password(password):
            return problem(422, 'Escolha uma senha sem termos ofensivos.')
        invalid = 'O link é inválido, expirou ou já foi usado. Solicite outro link.'
        if not isinstance(raw, str) or not RESET_TOKEN.fullmatch(raw):
            return problem(400, invalid)
        digest = token_hash(raw)
        reset = db.session.get(PasswordReset, digest)
        if not reset:
            return problem(400, invalid)
        user_id = reset.user_id
        if db.engine.dialect.name == 'sqlite':
            db.session.execute(update(User).where(User.id == user_id).values(status=User.status))
        user = User.query.filter_by(id=user_id, status='active').with_for_update().first()
        if not user or demo_password(user.email):
            return problem(400, invalid)
        consumed = db.session.execute(delete(PasswordReset.__table__).where(
            PasswordReset.token_digest == digest, PasswordReset.expires_at > now_utc(),
        ).returning(PasswordReset.token_digest)).scalar()
        if consumed is None:
            return problem(400, invalid)
        user.password_hash = generate_password_hash(password, method='scrypt')
        db.session.execute(delete(PasswordReset.__table__).where(PasswordReset.user_id == user_id))
        db.session.execute(delete(PasswordResetDelivery.__table__).where(PasswordResetDelivery.user_id == user_id))
        ServerSession.query.filter_by(user_id=user_id, revoked_at=None).update(
            {'revoked_at': now_utc()}, synchronize_session=False,
        )
        db.session.commit()
        return '', 204

    @app.post('/api/v1/auth/logout')
    @require_user()
    def logout():
        g.server_session.revoked_at = now_utc()
        db.session.commit()
        response = make_response('', 204)
        response.delete_cookie(app.config['SESSION_COOKIE_NAME'], path='/')
        return response

    @app.get('/api/v1/me')
    @require_user()
    def me():
        return jsonify(user=g.user.public())

    @app.get('/api/v1/courses')
    def list_courses():
        published = Course.query.filter_by(status='published')
        query = published.options(selectinload(Course.instructor))
        filters = {name: request.args.get(name, '').strip() for name in ('category', 'level', 'search')}
        if any('\x00' in value for value in filters.values()):
            return problem(422, 'Filtro do catálogo inválido')
        if filters['category']:
            query = query.filter(Course.category == filters['category'])
        if filters['level']:
            query = query.filter(Course.level == filters['level'])
        search = catalog_fold(filters['search'][:100])
        if search:
            def contains(column):
                folded = (func.catalog_fold(column) if db.engine.dialect.name == 'sqlite'
                          else func.lower(func.translate(column, CATALOG_ACCENTS, CATALOG_PLAIN)))
                return folded.contains(search, autoescape=True)

            lesson_match = db.session.query(Lesson.id).join(Section).filter(
                Section.course_id == Course.id, Lesson.status == 'published', contains(Lesson.title),
            ).exists()
            matches = [contains(Course.title), contains(Course.description), contains(Course.category),
                       Course.instructor.has(contains(User.name)), lesson_match]
            matches.extend(Course.category == category for category, goal in CATALOG_GOALS.items()
                           if search in catalog_fold(goal))
            for (category, title), instructor in DEMO_COURSE_INSTRUCTORS.items():
                if search in catalog_fold(instructor):
                    matches.append(and_(Course.category == category, Course.title == title,
                                        Course.instructor.has(User.email == DEMO_INSTRUCTOR_EMAIL)))
            query = query.filter(or_(*matches))

        cursor = request.args.get('cursor')
        if cursor:
            title, course_id = decode_course_cursor(cursor)
            query = query.filter(or_(Course.title > title, and_(Course.title == title, Course.id > course_id)))
        limit = min(max(request.args.get('limit', 20, type=int), 1), 100)
        items = query.order_by(Course.title, Course.id).limit(limit + 1).all()
        has_more = len(items) > limit
        items = items[:limit]
        lessons = {course.id: [] for course in items}
        if items:
            rows = db.session.query(Section.course_id, Lesson).select_from(Lesson).join(Section).filter(
                Section.course_id.in_(lessons), Lesson.status == 'published',
            ).order_by(Section.position, Lesson.position, Lesson.id)
            for course_id, lesson in rows:
                lessons[course_id].append(lesson)
        facets = published.with_entities(Course.category, Course.level).distinct().all()
        return jsonify(
            items=[c.public(include_titles=True, lessons=lessons[c.id]) for c in items],
            next_cursor=encode_course_cursor(items[-1]) if has_more else None,
            categories=sorted({category for category, _ in facets}),
            levels=sorted({level for _, level in facets}),
        )

    @app.get('/api/v1/courses/<course_id>')
    def course_detail(course_id):
        course = db.session.get(Course, course_id)
        if not course or course.status != 'published':
            return problem(404, 'Curso não encontrado')
        data = course.public(details=True)
        if g.user:
            enrollment = Enrollment.query.filter_by(student_id=g.user.id, course_id=course.id).first()
            data['enrollment_status'] = enrollment.status if enrollment else None
            if enrollment and enrollment.status == 'active':
                achievement = db.session.get(ProjectAchievement, (g.user.id, course_id))
                data['project_url'] = achievement.url if achievement else None
                shared = db.session.get(SharedCertificate, enrollment.id)
                data['certificate_verification_url'] = shared.verification_url() if shared else None
                data['certificate_available'] = bool(shared or db.session.get(IssuedCertificate, enrollment.id))
            data['completed_lesson_ids'] = [x.lesson_id for x in LessonCompletion.query.join(Lesson).join(Section).filter(LessonCompletion.student_id == g.user.id, Section.course_id == course.id).all()]
        return jsonify(data)

    @app.post('/api/v1/courses/<course_id>/enrollments')
    @require_user('student')
    def enroll(course_id):
        course = db.session.get(Course, course_id)
        if not course or course.status != 'published':
            return problem(404, 'Curso não encontrado')
        status = 'active' if course.price == 0 else 'pending_payment'
        statement = insert_for_database(Enrollment).values(
            id=str(uuid.uuid4()), student_id=g.user.id, course_id=course.id,
            status=status, activated_at=now_utc() if status == 'active' else None,
        )
        key = ['student_id', 'course_id']
        if status == 'active':
            statement = statement.on_conflict_do_update(
                index_elements=key, set_={'status': status, 'activated_at': statement.excluded.activated_at},
                where=Enrollment.status != status,
            )
        else:
            statement = statement.on_conflict_do_nothing(index_elements=key)
        created = db.session.execute(statement.returning(Enrollment.id)).scalar()
        if created and status == 'active':
            notify_enrollment(created, g.user.id, course.id)
        db.session.commit()
        enrollment = Enrollment.query.filter_by(student_id=g.user.id, course_id=course.id).one()
        return jsonify(enrollment.public()), (201 if status == 'active' else 202) if created else 200

    def notify_enrollment(enrollment_id, student_id, course_id):
        record_notification(f'enrollment:{enrollment_id}', student_id, 'enrollment_confirmed', course_id)

    def record_notification(key, student_id, event_type, course_id):
        statement = insert_for_database(NotificationOutbox).values(
            event_key=key, recipient_id=student_id, event_type=event_type, payload={'course_id': course_id},
        )
        db.session.execute(statement.on_conflict_do_nothing(index_elements=['event_key']))

    def owned_enrollment(enrollment_id, lock=False):
        if len(enrollment_id) != 36:
            return None
        query = Enrollment.query.filter_by(id=enrollment_id, student_id=g.user.id)
        return lock_enrollment(query) if lock else query.first()

    def lock_enrollment(query):
        if db.engine.dialect.name == 'sqlite':
            # SQLite serializes writers and does not implement SELECT FOR UPDATE.
            query.update({Enrollment.status: Enrollment.status}, synchronize_session=False)
        return query.with_for_update().first()

    def active_enrollment(course_id, lock=False):
        query = Enrollment.query.filter_by(student_id=g.user.id, course_id=course_id, status='active')
        return lock_enrollment(query) if lock else query.first()

    def payment_state(enrollment, payment):
        approved = bool(payment and payment.approved_at and enrollment.status == 'active')
        pending = bool(enrollment.status != 'active' and enrollment.course.status == 'published' and enrollment.course.price > 0)
        current = payment if approved or (pending and payment and payment.amount == enrollment.course.price) else None
        return jsonify(
            enrollment_status=enrollment.status,
            available=pending,
            course_title=current.course_title if current else enrollment.course.title,
            amount=float(current.amount if current else enrollment.course.price),
            method=current.method if current else None,
            reference=current.reference if current else None,
            qr_url=url_for('demo_pix_qr', enrollment_id=enrollment.id, reference=current.reference)
            if current and current.method == 'pix' and not approved else None,
            receipt_url=url_for('download_payment_receipt', enrollment_id=enrollment.id) if approved else None,
        )

    @app.get('/api/v1/me/enrollments/<enrollment_id>/payment')
    @require_user('student')
    def get_payment(enrollment_id):
        enrollment = owned_enrollment(enrollment_id)
        if not enrollment:
            return problem(404, 'Matrícula não encontrada')
        return payment_state(enrollment, db.session.get(DemoPayment, enrollment.id))

    @app.post('/api/v1/me/enrollments/<enrollment_id>/payment')
    @require_user('student')
    def prepare_payment(enrollment_id):
        enrollment = owned_enrollment(enrollment_id, lock=True)
        if not enrollment:
            return problem(404, 'Matrícula não encontrada')
        payment = db.session.get(DemoPayment, enrollment.id)
        if enrollment.status == 'active':
            return payment_state(enrollment, payment)
        course = enrollment.course
        if course.price <= 0 or course.status != 'published':
            return problem(409, 'Este curso está indisponível para pagamento')
        data = request.get_json(silent=True)
        method = data.get('method') if isinstance(data, dict) else None
        if not isinstance(method, str) or method not in METHODS:
            return problem(422, 'Escolha Pix, crédito ou débito')
        if not payment:
            payment = DemoPayment(enrollment_id=enrollment.id)
            db.session.add(payment)
        if payment.method != method or payment.amount != course.price:
            payment.method, payment.amount = method, course.price
            payment.course_title, payment.reference = course.title, str(uuid.uuid4())
        db.session.commit()
        return payment_state(enrollment, payment)

    @app.post('/api/v1/me/enrollments/<enrollment_id>/payment/approve')
    @require_user('student')
    def approve_payment(enrollment_id):
        enrollment = owned_enrollment(enrollment_id, lock=True)
        if not enrollment:
            return problem(404, 'Matrícula não encontrada')
        payment = db.session.get(DemoPayment, enrollment.id)
        if enrollment.status == 'active':
            return payment_state(enrollment, payment)
        data = request.get_json(silent=True)
        reference = data.get('reference') if isinstance(data, dict) else None
        if (not payment or payment.reference != reference or payment.amount != enrollment.course.price
                or enrollment.course.price <= 0 or enrollment.course.status != 'published'):
            return problem(409, 'Os dados do pagamento mudaram. Escolha a forma de pagamento novamente.')
        payment.approved_at = now_utc()
        enrollment.status, enrollment.activated_at = 'active', payment.approved_at
        notify_enrollment(enrollment.id, enrollment.student_id, enrollment.course_id)
        db.session.commit()
        return payment_state(enrollment, payment)

    @app.get('/api/v1/me/enrollments/<enrollment_id>/pix/<reference>.png')
    @require_user('student')
    def demo_pix_qr(enrollment_id, reference):
        enrollment = owned_enrollment(enrollment_id)
        payment = db.session.get(DemoPayment, enrollment.id) if enrollment else None
        if (not payment or payment.method != 'pix' or payment.reference != reference or payment.approved_at
                or enrollment.status == 'active' or payment.amount != enrollment.course.price
                or enrollment.course.status != 'published'):
            return problem(404, 'QR Code indisponível')
        return send_file(payment_qr(payment.reference), mimetype='image/png')

    @app.get('/api/v1/me/enrollments/<enrollment_id>/receipt')
    @require_user('student')
    def download_payment_receipt(enrollment_id):
        enrollment = owned_enrollment(enrollment_id)
        payment = db.session.get(DemoPayment, enrollment.id) if enrollment else None
        if not payment or not payment.approved_at or enrollment.status != 'active':
            return problem(404, 'Comprovante não disponível')
        return send_file(payment_receipt(payment, g.user.name), mimetype='application/pdf', as_attachment=True,
                         download_name=f'learnplay-comprovante-teste-{payment.reference}.pdf')

    @app.get('/api/v1/me/enrollments')
    @require_user()
    def my_enrollments():
        items = Enrollment.query.filter_by(student_id=g.user.id).order_by(Enrollment.created_at.desc()).all()
        active_ids = [item.course_id for item in items if item.status == 'active']
        targets = {}
        if active_ids:
            # Same fallback as the classroom: saved lesson, first unfinished, then first published.
            rows = (db.session.query(Section.course_id, Lesson.id, Lesson.title, CourseResume.id)
                    .select_from(Lesson).join(Section, Section.id == Lesson.section_id)
                    .outerjoin(CourseResume, and_(CourseResume.student_id == g.user.id,
                               CourseResume.course_id == Section.course_id, CourseResume.lesson_id == Lesson.id))
                    .outerjoin(LessonCompletion, and_(LessonCompletion.student_id == g.user.id,
                               LessonCompletion.lesson_id == Lesson.id))
                    .filter(Section.course_id.in_(active_ids), Lesson.status == 'published')
                    .order_by(Section.course_id, case((CourseResume.id.is_not(None), 0),
                              (LessonCompletion.id.is_(None), 1), else_=2),
                              Section.position, Lesson.position, Lesson.id))
            for course_id, lesson_id, title, saved in rows:
                if course_id not in targets:
                    targets[course_id] = {'id': lesson_id, 'title': title, 'saved': saved is not None}
        active_enrollment_ids = [item.id for item in items if item.status == 'active']
        paid_ids = {row.enrollment_id for row in db.session.query(DemoPayment.enrollment_id).filter(
            DemoPayment.enrollment_id.in_(active_enrollment_ids), DemoPayment.approved_at.is_not(None),
        )}
        issued = db.session.query(IssuedCertificate.enrollment_id).filter(
            IssuedCertificate.enrollment_id.in_(active_enrollment_ids))
        shared = db.session.query(SharedCertificate.enrollment_id).filter(
            SharedCertificate.enrollment_id.in_(active_enrollment_ids))
        certificate_ids = {row.enrollment_id for row in issued.union(shared)}
        return jsonify(items=[{
            **item.public(), 'resume_lesson': targets.get(item.course_id),
            'certificate_available': item.id in certificate_ids,
            'receipt_url': url_for('download_payment_receipt', enrollment_id=item.id) if item.id in paid_ids else None,
        } for item in items])

    @app.put('/api/v1/me/projects/<course_id>')
    @require_user('student')
    def save_project_achievement(course_id):
        enrollment = Enrollment.query.filter_by(student_id=g.user.id, course_id=course_id, status='active').first()
        if not enrollment or enrollment.course.status != 'published':
            return problem(403, 'Matrícula ativa necessária')
        if not course_lessons_completed(g.user.id, course_id):
            return problem(409, 'Conclua todas as aulas antes de registrar a entrega')
        body = request.get_json(silent=True)
        url = body.get('url') if isinstance(body, dict) else None
        if not isinstance(url, str) or len(url) > 2048:
            return problem(422, 'Informe um link HTTPS válido')
        url = url.strip()
        try:
            parsed = urlsplit(url)
            valid = (parsed.scheme == 'https' and parsed.hostname and parsed.username is None
                     and parsed.password is None and not any(ch.isspace() or ord(ch) < 32 or ch == '\\' for ch in url))
        except ValueError:
            valid = False
        if not valid:
            return problem(422, 'Informe um link HTTPS válido')
        insert = pg_insert if db.engine.dialect.name == 'postgresql' else sqlite_insert
        record = insert(ProjectAchievement).values(student_id=g.user.id, course_id=course_id, url=url)
        db.session.execute(record.on_conflict_do_update(index_elements=['student_id', 'course_id'], set_={'url': url}))
        db.session.commit()
        return jsonify(project_url=url)

    @app.get('/api/v1/me/favorites')
    @require_user('student')
    def my_favorites():
        favorites = Favorite.query.join(Course).filter(
            Favorite.student_id == g.user.id, Course.status == 'published').order_by(Favorite.created_at.desc()).all()
        return jsonify(items=[favorite.course.public() for favorite in favorites])

    @app.post('/api/v1/me/favorites/<course_id>')
    @require_user('student')
    def add_favorite(course_id):
        course = db.session.get(Course, course_id)
        if not course or course.status != 'published':
            return problem(404, 'Curso não encontrado')
        statement = insert_for_database(Favorite).values(student_id=g.user.id, course_id=course.id)
        db.session.execute(statement.on_conflict_do_nothing(index_elements=['student_id', 'course_id']))
        db.session.commit()
        return jsonify(course=course.public()), 201

    @app.delete('/api/v1/me/favorites/<course_id>')
    @require_user('student')
    def remove_favorite(course_id):
        favorite = Favorite.query.filter_by(student_id=g.user.id, course_id=course_id).first()
        if favorite:
            db.session.delete(favorite)
            db.session.commit()
        return '', 204

    @app.get('/api/v1/me/resume/<course_id>')
    @require_user('student')
    def get_course_resume(course_id):
        enrollment = Enrollment.query.filter_by(student_id=g.user.id, course_id=course_id, status='active').first()
        if not enrollment:
            return problem(403, 'Matrícula ativa necessária')
        resume = CourseResume.query.filter_by(student_id=g.user.id, course_id=course_id).first()
        return jsonify(course_id=course_id, lesson_id=resume.lesson_id if resume else None,
                       updated_at=resume.updated_at.isoformat() if resume else None)

    @app.put('/api/v1/me/resume/<course_id>')
    @require_user('student')
    def save_course_resume(course_id):
        enrollment = Enrollment.query.filter_by(student_id=g.user.id, course_id=course_id, status='active').first()
        if not enrollment:
            return problem(403, 'Matrícula ativa necessária')
        lesson_id = str((request.get_json(silent=True) or {}).get('lesson_id', ''))
        lesson = db.session.query(Lesson).join(Section).filter(
            Lesson.id == lesson_id, Section.course_id == course_id, Lesson.status == 'published').first()
        if not lesson:
            return problem(404, 'Aula publicada não encontrada neste curso')
        updated_at = now_utc()
        statement = insert_for_database(CourseResume).values(
            student_id=g.user.id, course_id=course_id, lesson_id=lesson.id, updated_at=updated_at,
        )
        db.session.execute(statement.on_conflict_do_update(
            index_elements=['student_id', 'course_id'],
            set_={'lesson_id': statement.excluded.lesson_id, 'updated_at': statement.excluded.updated_at},
        ))
        db.session.commit()
        return jsonify(course_id=course_id, lesson_id=lesson.id, updated_at=updated_at.isoformat())

    @app.get('/api/v1/courses/<course_id>/lessons')
    @require_user('student')
    def course_lessons(course_id):
        enrollment = Enrollment.query.filter_by(student_id=g.user.id, course_id=course_id, status='active').first()
        if not enrollment:
            return problem(403, 'Matrícula ativa necessária')
        course = db.session.get(Course, course_id)
        if not course:
            return problem(404, 'Curso não encontrado')
        rows = db.session.query(Section, Lesson).join(Lesson, Lesson.section_id == Section.id).filter(Section.course_id == course_id, Lesson.status == 'published').order_by(Section.position, Lesson.position).all()
        completed = {x.lesson_id for x in LessonCompletion.query.join(Lesson).join(Section).filter(LessonCompletion.student_id == g.user.id, Section.course_id == course_id).all()}
        sections = {}
        for section, lesson in rows:
            sections.setdefault(section.id, {'id': section.id, 'title': section.title, 'lessons': []})['lessons'].append({**lesson.public(), 'completed': lesson.id in completed})
        return jsonify(items=list(sections.values()), progress_percent=progress_for(g.user.id, course_id))

    @app.put('/api/v1/lessons/<lesson_id>/completion')
    @require_user('student')
    def complete_lesson(lesson_id):
        lesson = db.session.get(Lesson, lesson_id)
        section = db.session.get(Section, lesson.section_id) if lesson else None
        if not lesson or not section or lesson.status != 'published':
            return problem(404, 'Aula não encontrada')
        enrollment = active_enrollment(section.course_id, lock=True)
        if not enrollment:
            return problem(403, 'Matrícula ativa necessária')
        completion = LessonCompletion.query.filter_by(student_id=g.user.id, lesson_id=lesson.id).first()
        if not completion:
            completion = LessonCompletion(student_id=g.user.id, lesson_id=lesson.id)
            db.session.add(completion)
            db.session.flush()
            pct = progress_for(g.user.id, section.course_id)
            if pct == 100:
                certificate_record(enrollment, db.session.get(SharedCertificate, enrollment.id), completed=True)
                record_notification(f'course-complete:{g.user.id}:{section.course_id}', g.user.id,
                                    'course_completed', section.course_id)
            db.session.commit()
        return jsonify(lesson_id=lesson.id, completed_at=completion.completed_at.isoformat(), progress_percent=progress_for(g.user.id, section.course_id))

    @app.get('/api/v1/me/progress/<course_id>')
    @require_user('student')
    def my_progress(course_id):
        return jsonify(course_id=course_id, progress_percent=progress_for(g.user.id, course_id))

    def certificate_record(enrollment, shared=None, *, completed=False):
        existing = db.session.get(IssuedCertificate, enrollment.id)
        if existing:
            return existing
        if shared:
            certificate = IssuedCertificate(enrollment_id=enrollment.id, holder_name=shared.holder_name,
                                            course_title=shared.course_title, issued_at=shared.issued_at)
        elif completed or course_lessons_completed(enrollment.student_id, enrollment.course_id):
            certificate = IssuedCertificate(enrollment_id=enrollment.id, holder_name=g.user.name,
                                            course_title=enrollment.course.title, issued_at=now_utc())
        else:
            return None
        db.session.add(certificate)
        return certificate

    @app.route('/api/v1/me/certificates/<course_id>/share', methods=['PUT', 'DELETE'])
    @require_user('student')
    def share_certificate(course_id):
        enrollment = active_enrollment(course_id, lock=True)
        if not enrollment:
            return problem(404, 'Curso ou matrícula ativa não encontrada')
        certificate = db.session.get(SharedCertificate, enrollment.id)
        if request.method == 'DELETE':
            if certificate:
                certificate_record(enrollment, certificate)
                db.session.delete(certificate)
                db.session.commit()
            return '', 204
        issued = certificate_record(enrollment, certificate)
        if issued is None:
            return problem(409, 'Conclua todas as aulas antes de compartilhar o certificado')
        if certificate is None:
            certificate = SharedCertificate(enrollment_id=enrollment.id, token=secrets.token_urlsafe(24),
                                            holder_name=issued.holder_name, course_title=issued.course_title,
                                            issued_at=issued.issued_at)
            db.session.add(certificate)
        # Capture the URL before commit so a concurrent revoke cannot expire the ORM instance first.
        verification_url = certificate.verification_url()
        db.session.commit()
        return jsonify(verification_url=verification_url)

    @app.get('/certificados/verificar/<token>')
    def verify_shared_certificate(token):
        certificate = None
        if len(token) == 32:
            certificate = (SharedCertificate.query.join(Enrollment).join(User, User.id == Enrollment.student_id)
                           .filter(SharedCertificate.token == token, Enrollment.status == 'active',
                                   User.status == 'active').first())
        if not certificate:
            return render_template('certificate_verification.html', certificate=None), 404
        return render_template('certificate_verification.html', certificate=certificate,
                               issued_on=certificate.issued_at.strftime('%d/%m/%Y'))

    @app.get('/api/v1/me/certificates/<course_id>')
    @require_user('student')
    def course_certificate(course_id):
        enrollment = active_enrollment(course_id, lock=True)
        if not enrollment:
            return problem(404, 'Curso ou matrícula ativa não encontrada')
        issued = certificate_record(enrollment, db.session.get(SharedCertificate, enrollment.id))
        if issued is None:
            return problem(409, 'Conclua todas as aulas antes de emitir o certificado')
        certificate_id = uuid.uuid5(uuid.NAMESPACE_URL, f'learnplay:certificate:{g.user.id}:{course_id}').hex[:16].upper()
        student_name = html_escape(issued.holder_name)
        course_title = html_escape(issued.course_title)
        issued_on = issued.issued_at.strftime('%d/%m/%Y')
        db.session.commit()
        nonce = secrets.token_urlsafe(24)
        g.certificate_script_nonce = nonce
        page = f'''<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Certificado LearnPlay — {course_title}</title>
<style>
*{{box-sizing:border-box}}body{{margin:0;padding:32px;background:#f0eef7;color:#242239;font-family:Georgia,"Times New Roman",serif}}
.sheet{{position:relative;display:flex;min-height:calc(100vh - 64px);align-items:center;justify-content:center;border:12px solid #7455e8;background:#fff;padding:8vw;text-align:center}}
.sheet:before{{content:"";position:absolute;inset:12px;border:1px solid #d8d0f4;pointer-events:none}}
.content{{max-width:900px}}.brand{{font:800 16px Arial,sans-serif;letter-spacing:4px;color:#7455e8;text-transform:uppercase}}
h1{{margin:44px 0 12px;font-size:clamp(38px,6vw,66px);font-weight:400}}.intro{{font:18px/1.7 Arial,sans-serif;color:#66647a}}
.name{{margin:30px 0 12px;font-size:clamp(32px,5vw,52px);color:#4e3ba4}}.course{{font-size:clamp(22px,3vw,34px);font-weight:700}}
.date{{margin-top:42px;font:14px Arial,sans-serif;color:#66647a}}.id{{margin-top:12px;font:11px Arial,sans-serif;color:#89879a}}
.print{{display:block;margin:0 0 16px auto;border:0;border-radius:10px;background:#7455e8;color:white;padding:12px 16px;min-height:44px;font:700 14px Arial,sans-serif;cursor:pointer}}
@media(max-width:540px){{body{{padding:12px}}.sheet{{border-width:6px;padding:28px 18px}}.content{{overflow-wrap:anywhere}}.print{{width:100%}}}}
@media print{{@page{{size:A4 landscape;margin:0}}body{{padding:0;background:white}}.sheet{{min-height:100vh;border-width:12px}}.print{{display:none}}}}
</style></head><body><button type="button" class="print" id="print-certificate">Imprimir / salvar em PDF</button>
<main class="sheet"><div class="content"><div class="brand">LearnPlay · aprender abre caminhos</div><h1>Certificado de conclusão</h1>
<p class="intro">Certificamos que</p><div class="name">{student_name}</div>
<p class="intro">concluiu todas as aulas do curso</p><div class="course">{course_title}</div>
<p class="date">Emitido em {issued_on}</p><p class="id">Identificador do certificado: LP-{certificate_id}</p></div></main>
<script nonce="{nonce}">document.getElementById('print-certificate').addEventListener('click', () => window.print());</script>
</body></html>'''
        response = make_response(page)
        response.headers['Content-Type'] = 'text/html; charset=utf-8'
        response.headers['Cache-Control'] = 'no-store'
        response.headers['Content-Disposition'] = f'inline; filename="certificado-learnplay-{certificate_id}.html"'
        return response

    def assessment_course(course_id, *, read=False):
        if db.engine.dialect.name == 'sqlite' and not read:
            db.session.execute(update(Course).where(Course.id == course_id).values(status=Course.status))
        return db.session.get(Course, course_id, with_for_update={'read': read}, populate_existing=True)

    @app.post('/api/v1/courses/<course_id>/assessments/<assessment_id>/attempts')
    @require_user('student')
    def submit_assessment(course_id, assessment_id):
        # Serialize attempts on the enrollment, and prevent concurrent edits while grading.
        enrollment = active_enrollment(course_id, lock=True)
        course = assessment_course(course_id, read=True) if enrollment else None
        original = Assessment.query.filter_by(course_id=course.id).first() if course else None
        if not original:
            return problem(403, 'Avaliação indisponível sem matrícula ativa')
        revision = latest_assessment_revision(original.id)
        assessment = revision or original
        if assessment.id != assessment_id:
            belongs_to_course = assessment_id == original.id or AssessmentRevision.query.filter_by(
                id=assessment_id, assessment_id=original.id).first() is not None
            if belongs_to_course:
                return problem(409, 'A avaliação foi atualizada. Reabra a sala de aula para responder à versão atual.')
            return problem(403, 'Avaliação indisponível sem matrícula ativa')

        if revision:
            questions = {q['id']: (q['options'], q['correct_option']) for q in revision.questions}
            attempts = AssessmentRevisionAttempt.query.filter_by(student_id=g.user.id, revision_id=revision.id)
            new_attempt = AssessmentRevisionAttempt(revision_id=revision.id, student_id=g.user.id)
        else:
            original_questions = AssessmentQuestion.query.filter_by(assessment_id=original.id).all()
            questions = {q.id: (q.options, q.correct_option) for q in original_questions}
            attempts = AssessmentAttempt.query.filter_by(student_id=g.user.id, assessment_id=original.id)
            new_attempt = AssessmentAttempt(assessment_id=original.id, student_id=g.user.id)

        previous = attempts.all()
        if len(previous) >= assessment.max_attempts:
            return problem(409, 'Limite de tentativas atingido')
        answers = (request.get_json(silent=True) or {}).get('answers', {})
        if not isinstance(answers, dict) or answers.keys() != questions.keys() or any(
            type(answers[qid]) is not int or not 0 <= answers[qid] < len(options)
            for qid, (options, _) in questions.items()
        ):
            return problem(422, 'Responda todas as questões')
        incorrect_ids = [qid for qid, (_, correct) in questions.items() if answers[qid] != correct]
        score = round(100 * (len(questions) - len(incorrect_ids)) / len(questions)) if questions else 0
        attempt_number = len(previous) + 1
        new_attempt.attempt_number, new_attempt.score = attempt_number, score
        best_score = max([attempt.score for attempt in previous] + [score])
        passed = score >= assessment.passing_score
        remaining = assessment.max_attempts - attempt_number
        db.session.add(new_attempt)
        db.session.commit()
        return jsonify(attempt_number=attempt_number, score=score, passed=passed,
                       best_score=best_score, attempts_remaining=remaining,
                       incorrect_question_ids=incorrect_ids)

    @app.get('/api/v1/instructor/courses')
    @require_user('instructor', 'admin')
    def instructor_courses():
        q = Course.query if g.user.role == 'admin' else Course.query.filter_by(instructor_id=g.user.id)
        return jsonify(items=[c.public(details=True) for c in q.order_by(Course.title).all()])

    @app.post('/api/v1/instructor/courses')
    @require_user('instructor', 'admin')
    def create_course():
        data = request.get_json(silent=True) or {}
        course = Course(
            instructor_id=g.user.id,
            title=validated_text(data.get('title'), 'Título', 4, 140),
            description=validated_text(data.get('description'), 'Descrição', 1, 20000),
            price=validated_price(data.get('price', 0)),
            category=validated_text(data.get('category', 'Geral'), 'Categoria', 1, 60),
            level=validated_text(data.get('level', 'Iniciante'), 'Nível', 1, 30),
            status='draft',
        )
        db.session.add(course)
        db.session.flush()
        section = Section(course_id=course.id, title='Comece por aqui', position=1)
        db.session.add(section)
        db.session.flush()
        db.session.add(Lesson(section_id=section.id, title='Boas-vindas', description='Apresente o objetivo do curso.', position=1, duration_seconds=300, status='draft'))
        db.session.commit()
        return jsonify(course=course.public(details=True)), 201

    @app.patch('/api/v1/instructor/courses/<course_id>')
    @require_user('instructor', 'admin')
    def update_course(course_id):
        course = db.session.get(Course, course_id)
        if not course or (g.user.role != 'admin' and course.instructor_id != g.user.id):
            return problem(404, 'Curso não encontrado')
        data = request.get_json(silent=True) or {}
        for field, label, bounds in (
            ('title', 'Título', (4, 140)), ('description', 'Descrição', (1, 20000)),
            ('category', 'Categoria', (1, 60)), ('level', 'Nível', (1, 30)),
        ):
            if field in data:
                setattr(course, field, validated_text(data[field], label, *bounds))
        if 'price' in data:
            course.price = validated_price(data['price'])
        if 'status' in data:
            if data['status'] not in ('draft', 'published', 'archived'):
                return problem(422, 'Estado inválido')
            if data['status'] == 'published' and (not course.title or not course.description or Lesson.query.join(Section).filter(Section.course_id == course.id, Lesson.status == 'published').count() < 1):
                return problem(422, 'Publique ao menos uma aula antes de publicar o curso')
            course.status = data['status']
        db.session.commit()
        return jsonify(course=course.public(details=True))

    @app.post('/api/v1/instructor/courses/<course_id>/lessons')
    @require_user('instructor', 'admin')
    def create_lesson(course_id):
        course = db.session.get(Course, course_id)
        if not course or (g.user.role != 'admin' and course.instructor_id != g.user.id):
            return problem(404, 'Curso não encontrado')
        data = request.get_json(silent=True) or {}
        title = validated_text(data.get('title'), 'Título da aula', 3, 140)
        description = validated_text(data.get('description', ''), 'Descrição da aula', 0, 20000)
        duration = validated_integer(data.get('duration_seconds', 600), 'Duração em segundos', 60, 14400)
        status = data.get('status', 'draft')
        if status not in ('draft', 'published'):
            return problem(422, 'Estado inválido')
        section = Section.query.filter_by(course_id=course.id).order_by(Section.position).first()
        if not section:
            section = Section(course_id=course.id, title='Conteúdo do curso', position=1)
            db.session.add(section)
            db.session.flush()
        position = (db.session.query(func.max(Lesson.position)).filter_by(section_id=section.id).scalar() or 0) + 1
        lesson = Lesson(section_id=section.id, title=title, description=description,
                        duration_seconds=duration, position=position, status=status)
        db.session.add(lesson)
        db.session.commit()
        return jsonify(lesson=lesson.public(), status=lesson.status), 201

    @app.patch('/api/v1/instructor/courses/<course_id>/lessons/<lesson_id>')
    @require_user('instructor', 'admin')
    def update_lesson(course_id, lesson_id):
        course = db.session.get(Course, course_id)
        lesson = db.session.get(Lesson, lesson_id)
        section = db.session.get(Section, lesson.section_id) if lesson else None
        if not course or not lesson or not section or section.course_id != course.id or (g.user.role != 'admin' and course.instructor_id != g.user.id):
            return problem(404, 'Aula não encontrada')
        data = request.get_json(silent=True) or {}
        if 'title' in data:
            lesson.title = validated_text(data['title'], 'Título da aula', 3, 140)
        if 'description' in data:
            lesson.description = validated_text(data['description'], 'Descrição da aula', 0, 20000)
        if 'duration_seconds' in data:
            lesson.duration_seconds = validated_integer(data['duration_seconds'], 'Duração em segundos', 60, 14400)
        if 'status' in data:
            if data['status'] not in ('draft', 'published', 'archived'):
                return problem(422, 'Estado inválido')
            lesson.status = data['status']
        db.session.commit()
        return jsonify(lesson=lesson.public(), status=lesson.status)

    @app.put('/api/v1/instructor/courses/<course_id>/assessment')
    @require_user('instructor', 'admin')
    def save_assessment(course_id):
        course = assessment_course(course_id)
        if not course or (g.user.role != 'admin' and course.instructor_id != g.user.id):
            return problem(404, 'Curso não encontrado')
        data = request.get_json(silent=True) or {}
        questions = data.get('questions', [])
        if not isinstance(questions, list) or not 1 <= len(questions) <= 30:
            return problem(422, 'Informe de 1 a 30 questões')
        original = Assessment.query.filter_by(course_id=course.id).first()
        revision = latest_assessment_revision(original.id) if original else None
        current = revision or original
        title = validated_text(data.get('title', current.title if current else 'Avaliação'), 'Título', 1, 140)
        passing_score = validated_integer(data.get('passing_score', 70), 'Nota mínima', 0, 100)
        max_attempts = validated_integer(data.get('max_attempts', 3), 'Tentativas', 1, 10)
        parsed = []
        for item in questions:
            options = item.get('options') if isinstance(item, dict) else None
            if not isinstance(options, list) or not 2 <= len(options) <= 10:
                return problem(422, 'Informe de 2 a 10 alternativas por questão')
            parsed.append({
                'prompt': validated_text(item.get('prompt'), 'Enunciado', 1, 400),
                'options': [validated_text(option, 'Alternativa', 1, 400) for option in options],
                'correct_option': validated_integer(item.get('correct_option'), 'Alternativa correta', 0, len(options) - 1),
            })

        if original:
            if revision:
                previous_questions = [{key: row[key] for key in ('prompt', 'options', 'correct_option')}
                                      for row in revision.questions]
            else:
                rows = AssessmentQuestion.query.filter_by(assessment_id=original.id).order_by(
                    AssessmentQuestion.position, AssessmentQuestion.id).all()
                previous_questions = [{'prompt': row.prompt, 'options': row.options, 'correct_option': row.correct_option}
                                      for row in rows]
            if (title, passing_score, max_attempts, parsed) == (
                current.title, current.passing_score, current.max_attempts, previous_questions,
            ):
                return jsonify(assessment=current.public())
            assessment = AssessmentRevision(
                assessment_id=original.id, version=(revision.version + 1 if revision else 2),
                title=title, passing_score=passing_score, max_attempts=max_attempts,
                questions=[{'id': str(uuid.uuid4()), **question} for question in parsed],
            )
            db.session.add(assessment)
        else:
            assessment = Assessment(course_id=course.id, title=title,
                                    passing_score=passing_score, max_attempts=max_attempts)
            db.session.add(assessment)
            db.session.flush()
            db.session.add_all(AssessmentQuestion(assessment_id=assessment.id, position=pos, **question)
                               for pos, question in enumerate(parsed, 1))
        db.session.commit()
        return jsonify(assessment=assessment.public())

    def lock_admin_user_change(user_id):
        if db.engine.dialect.name == 'postgresql':
            db.session.execute(db.text('SELECT pg_advisory_xact_lock(274991, 2)'))
        else:
            db.session.execute(update(User).where(User.id == user_id).values(status=User.status))
        actor = db.session.get(User, g.user.id, populate_existing=True)
        if not actor or actor.role != 'admin' or actor.status != 'active':
            return None, None
        target = db.session.get(User, user_id, populate_existing=True, with_for_update={'key_share': True})
        return actor, target

    @app.patch('/api/v1/admin/users/<user_id>')
    @require_user('admin')
    def admin_update_user(user_id):
        actor, user = lock_admin_user_change(user_id)
        if not actor:
            return problem(403, 'Perfil sem permissão para esta operação')
        if not user:
            return problem(404, 'Usuário não encontrado')
        data = request.get_json(silent=True) or {}
        role = data.get('role', user.role)
        status = data.get('status', user.status)
        if role not in ('student', 'instructor', 'admin'):
            return problem(422, 'Perfil inválido')
        if status not in ('active', 'suspended'):
            return problem(422, 'Estado inválido')
        if (role, status) != (user.role, user.status):
            if user.id == actor.id:
                return problem(409, 'Você não pode alterar o acesso da própria conta administrativa')
            if user.role == 'admin' and user.status == 'active' and (role, status) != ('admin', 'active'):
                if User.query.filter_by(role='admin', status='active').count() <= 1:
                    return problem(409, 'A plataforma precisa manter ao menos um administrador ativo')
            user.role, user.status = role, status
            ServerSession.query.filter_by(user_id=user.id, revoked_at=None).update(
                {'revoked_at': now_utc()}, synchronize_session=False,
            )
        db.session.commit()
        return jsonify(user=user.public())

    @app.delete('/api/v1/admin/users/<user_id>')
    @require_user('admin')
    def admin_delete_student(user_id):
        actor, user = lock_admin_user_change(user_id)
        if not actor:
            return problem(403, 'Perfil sem permissão para esta operação')
        if not user:
            return problem(404, 'Usuário não encontrado')
        if user.role != 'student':
            return problem(409, 'Somente contas de alunos podem ser excluídas por esta ação')
        if Course.query.filter_by(instructor_id=user.id).first():
            return problem(409, 'Transfira os cursos vinculados antes de excluir esta conta')

        enrollment_ids = db.session.query(Enrollment.id).filter_by(student_id=user.id).subquery()
        SharedCertificate.query.filter(SharedCertificate.enrollment_id.in_(enrollment_ids.select())).delete(synchronize_session=False)
        IssuedCertificate.query.filter(IssuedCertificate.enrollment_id.in_(enrollment_ids.select())).delete(synchronize_session=False)
        DemoPayment.query.filter(DemoPayment.enrollment_id.in_(enrollment_ids.select())).delete(synchronize_session=False)
        PaymentEvent.query.filter(PaymentEvent.enrollment_id.in_(enrollment_ids.select())).delete(synchronize_session=False)
        AssessmentAttempt.query.filter_by(student_id=user.id).delete(synchronize_session=False)
        AssessmentRevisionAttempt.query.filter_by(student_id=user.id).delete(synchronize_session=False)
        ProjectAchievement.query.filter_by(student_id=user.id).delete(synchronize_session=False)
        CourseResume.query.filter_by(student_id=user.id).delete(synchronize_session=False)
        LessonCompletion.query.filter_by(student_id=user.id).delete(synchronize_session=False)
        Favorite.query.filter_by(student_id=user.id).delete(synchronize_session=False)
        NotificationOutbox.query.filter_by(recipient_id=user.id).delete(synchronize_session=False)
        PasswordReset.query.filter_by(user_id=user.id).delete(synchronize_session=False)
        PasswordResetDelivery.query.filter_by(user_id=user.id).delete(synchronize_session=False)
        ServerSession.query.filter_by(user_id=user.id).delete(synchronize_session=False)
        Enrollment.query.filter_by(student_id=user.id).delete(synchronize_session=False)
        db.session.delete(user)
        db.session.commit()
        return '', 204

    @app.get('/api/v1/admin/users')
    @require_user('admin')
    def admin_users():
        return jsonify(items=[x.public() for x in User.query.order_by(User.name).all()])

    return app


def problem(status, detail):
    return jsonify(type='about:blank', title='Erro na solicitação', status=status, detail=detail), status


def seed_demo_data():
    """Seed predictable local demo accounts and the LearnPlay catalog."""
    if User.query.first():
        return
    from flask import current_app
    configured = [os.getenv(key) for _, key, _ in DEMO_ACCOUNTS]
    if production_mode(current_app) and (
        any(not value or len(value) < 16 or len(value) > 128 or value in {row[2] for row in DEMO_ACCOUNTS} for value in configured)
        or len(set(configured)) != len(configured)
    ):
        current_app.logger.warning('Demo seed skipped: production requires three unique non-default secrets.')
        return
    student = User(name='Ana Martins', email='aluna@learnplay.local', password_hash=generate_password_hash(os.getenv('DEMO_STUDENT_PASSWORD', 'Aluno12345!'), method='scrypt'), role='student')
    teacher = User(name='Rafael Costa', email=DEMO_INSTRUCTOR_EMAIL, password_hash=generate_password_hash(os.getenv('DEMO_INSTRUCTOR_PASSWORD', 'Professor123!'), method='scrypt'), role='instructor')
    admin = User(name='Equipe LearnPlay', email='admin@learnplay.local', password_hash=generate_password_hash(os.getenv('DEMO_ADMIN_PASSWORD', 'Admin123456!'), method='scrypt'), role='admin')
    db.session.add_all([student, teacher, admin])
    db.session.flush()
    courses = [
        Course(instructor_id=teacher.id, title='Python do zero ao primeiro projeto', description='Aprenda lógica, estruturas de dados e automação criando projetos práticos desde a primeira aula.', category='Programação', level='Iniciante', price=0, status='published', cover_color='violet'),
        Course(instructor_id=teacher.id, title='Design de interfaces digitais', description='Construa interfaces acessíveis, consistentes e prontas para testes com fundamentos de UX e UI.', category='Design', level='Intermediário', price=89.90, status='published', cover_color='orange'),
        Course(instructor_id=teacher.id, title='Git e GitHub para equipes', description='Domine branches, revisão de código e colaboração em projetos reais.', category='Tecnologia', level='Iniciante', price=49.90, status='published', cover_color='blue'),
        Course(instructor_id=teacher.id, title='Comunicação e liderança', description='Práticas para conduzir reuniões, dar feedback e alinhar objetivos.', category='Negócios', level='Todos os níveis', price=0, status='published', cover_color='green'),
    ]
    db.session.add_all(courses)
    db.session.flush()
    for course, topics in zip(courses, [
        ['Primeiros passos com Python', 'Variáveis e tipos de dados', 'Decisões e repetições', 'Projeto: lista de tarefas'],
        ['Princípios de UX', 'Tipografia e cor', 'Componentes e estados'],
        ['Versionamento na prática', 'Branches e merges', 'Pull requests'],
        ['Comunicação clara', 'Feedback que desenvolve', 'Plano de ação'],
    ]):
        section = Section(course_id=course.id, title='Fundamentos e prática', position=1)
        db.session.add(section)
        db.session.flush()
        for pos, title in enumerate(topics, 1):
            db.session.add(Lesson(section_id=section.id, title=title, description=f'Conteúdo demonstrativo: {title.lower()}.', position=pos, duration_seconds=600 + pos * 120))
        assessment = Assessment(course_id=course.id, title='Revisão do módulo', passing_score=70, max_attempts=3)
        db.session.add(assessment)
        db.session.flush()
        db.session.add_all([
            AssessmentQuestion(assessment_id=assessment.id, prompt='Qual é o objetivo principal deste módulo?', options=['Aplicar os conceitos em um exercício', 'Ignorar a prática', 'Evitar revisar o conteúdo'], correct_option=0, position=1),
            AssessmentQuestion(assessment_id=assessment.id, prompt='Qual é uma boa forma de consolidar o aprendizado?', options=['Não praticar', 'Construir um pequeno projeto', 'Pular todas as aulas'], correct_option=1, position=2),
        ])
    db.session.commit()


app = create_app()
if __name__ == '__main__':
    with app.app_context():
        db.create_all()
        if os.getenv('SEED_DEMO', 'true').lower() == 'true':
            seed_demo_data()
        revoke_insecure_demo_sessions()
    app.run(host='0.0.0.0', port=int(os.getenv('PORT', '5000')), debug=False)







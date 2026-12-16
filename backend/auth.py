import hashlib
import hmac
import secrets


def hash_password(password):
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac('sha256', password.encode(), salt.encode(), 600000).hex()
    return f'pbkdf2_sha256${salt}${digest}'


def check_password(password, stored):
    if not stored.startswith('pbkdf2_sha256$'):
        return hmac.compare_digest(password.encode(), stored.encode())
    _, salt, digest = stored.split('$')
    actual = hashlib.pbkdf2_hmac('sha256', password.encode(), salt.encode(), 600000).hex()
    return hmac.compare_digest(actual, digest)

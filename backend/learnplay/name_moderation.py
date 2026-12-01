"""Screen display names and new credentials for offensive terms locally."""
import re
import unicodedata

from badwords import Options, ProfanityFilter


_display_name_filter = ProfanityFilter()
_display_name_filter.init(options=Options(
    split_on_punctuation=True, collapse_repeats=True, leetspeak=True,
))

# Common insults in languages outside the packaged dictionaries.
_display_name_filter.add_words([
    'شرموطة', 'قحبة', 'كس امك',
    '他妈的', '傻逼', '婊子', '操你妈',
    'चूतिया', 'मादरचोद', 'बहनचोद',
    'מניאק', 'בן זונה',
    'địt mẹ', 'đụ má', 'con đĩ',
    'putang ina', 'tangina',
])


_PORTUGUESE_OFFENSIVE_PHRASE = re.compile(r'(?<!\w)(?:meu[\W_]+pau|senta[\W_]+no[\W_]+pau)(?!\w)')

_CREDENTIAL_PHRASE = re.compile(r'(?<![^\W\d_])(?:meupau|sentanopau)(?![^\W\d_])')
_CREDENTIAL_SEPARATOR = re.compile(r'[\W_]+')
_DIGIT_TRANSITION = re.compile(r'(?<=[^\W\d_])(?=\d)|(?<=\d)(?=[^\W\d_])')
_COMMON_NAMES = frozenset({'pinto', 'dick', 'dyke', 'pau'})


def _contains_offensive_term(value: str, *, credential: bool = False) -> bool:
    # Remove invisible format characters so they cannot split a word.
    comparable = ''.join(char for char in value if unicodedata.category(char) != 'Cf')
    # Omit optional Arabic vowel marks and elongation before matching.
    comparable = re.sub(r'[\u0640\u064b-\u065f\u0670]', '', comparable)
    variants = [comparable]
    if credential:
        # Check intact tokens for letter substitutions, then also check words
        # separated by punctuation or digits commonly appended to credentials.
        words = _CREDENTIAL_SEPARATOR.sub(' ', unicodedata.normalize('NFC', comparable))
        variants = [words, _DIGIT_TRANSITION.sub(' ', words)]

    for text in variants:
        latin = ''.join(char for char in unicodedata.normalize('NFKD', text.casefold())
                        if not unicodedata.combining(char))
        if _PORTUGUESE_OFFENSIVE_PHRASE.search(latin) or (credential and _CREDENTIAL_PHRASE.search(latin)):
            return True
        # These terms also occur in given names and surnames.
        name_parts = [part for part in text.split() if not credential or part.isalpha()]
        known_names = _COMMON_NAMES if len(name_parts) > 1 else ()
        if any(match.word.casefold() not in known_names for match in _display_name_filter.find(text)):
            return True
    return False


def has_offensive_name(name: str) -> bool:
    return _contains_offensive_term(name)


def has_offensive_email(email: str) -> bool:
    local_part, _, _ = email.partition('@')
    return _contains_offensive_term(local_part, credential=True)


def has_offensive_password(password: str) -> bool:
    return _contains_offensive_term(password, credential=True)
